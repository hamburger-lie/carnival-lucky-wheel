import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { system } from './system.js';
import {
  Headers,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Param } from '@nestjs/common';
import { localDatabase } from './local-database.js';
import { parseBoothFile } from './booth-import.js';
import { randomInt } from 'node:crypto';
import {
  Controller,
  Get,
  Post,
  Body,
  BadRequestException,
} from '@nestjs/common';
import mysql from 'mysql2/promise';
import {
  companyCodeInTransaction,
  ensureBoothPublicCodes,
  ensureCompanyCode,
  matchTransactionReceipt,
  pavilionFence,
  resolveDealCodeInput,
  runOcr,
  validateDrawLocation,
  verifyLabelFromTransaction,
} from './h5-alignment.js';

export const db = process.env.CARNIVAL_LOCAL_DB
  ? localDatabase()
  : mysql.createPool({
      host: '127.0.0.1',
      port: 3307,
      user: 'carnival',
      password: 'carnival_dev',
      database: 'carnival',
      connectionLimit: 10,
    });
function imageUrl(value: unknown) {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!url) return '';
  if (url.length <= 2048 && /^https:\/\/[^\s]+$/i.test(url)) {
    try { return new URL(url).href; } catch { /* Invalid URL. */ }
  }
  throw new BadRequestException('图片地址须为有效 HTTPS 链接');
}

function prizeImage(value: unknown) {
  if (typeof value === 'string' && value.startsWith('data:')) {
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))
      throw new BadRequestException('奖品图片仅支持 PNG、JPG、WebP');
    const bytes = Buffer.from(value.slice(value.indexOf(',') + 1), 'base64');
    if (bytes.length > 2 * 1024 * 1024)
      throw new BadRequestException('奖品图片请控制在 2MB 以内');
    const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    const mime = value.slice(5, value.indexOf(';'));
    if (!(mime === 'image/png' && png || mime === 'image/jpeg' && jpeg || mime === 'image/webp' && webp))
      throw new BadRequestException('图片文件格式无效');
    return value;
  }
  return imageUrl(value);
}

@Controller()
export class AppController {
  async onModuleInit() {
    await db.query("CREATE TABLE IF NOT EXISTS applicant_details (user_id BIGINT PRIMARY KEY, company VARCHAR(150), latest_submission TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
    await db.query("CREATE TABLE IF NOT EXISTS booth_details (booth_id BIGINT PRIMARY KEY, booth_number VARCHAR(100))");
    await db.query("CREATE TABLE IF NOT EXISTS review_history (application_id BIGINT, revision INT, decision VARCHAR(20), note TEXT, actor BIGINT, created TIMESTAMP DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(application_id,revision))");
    await db.query("CREATE TABLE IF NOT EXISTS failed_evidence (attempt_id VARCHAR(40) PRIMARY KEY, transaction_id BIGINT, image_path VARCHAR(180), parsed TEXT, reason TEXT, created TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
    await db.query("CREATE TABLE IF NOT EXISTS reviewed_files (application_id BIGINT, revision INT, file_id BIGINT, PRIMARY KEY(application_id,revision,file_id))");
    await db.query("CREATE TABLE IF NOT EXISTS evidence (transaction_id BIGINT PRIMARY KEY, digest VARCHAR(64) UNIQUE, image_path VARCHAR(180), parsed TEXT, reason TEXT)");
    await db.query("INSERT IGNORE INTO coupons(user_id,type,source_type,source_id) SELECT a.user_id,'qualification','approval',a.id FROM applications a WHERE a.status='approved' AND NOT EXISTS (SELECT 1 FROM coupons c WHERE c.user_id=a.user_id AND c.type='qualification' AND c.source_type IN ('approval','checkin','invite'))");
    await db.query("CREATE TABLE IF NOT EXISTS company_codes (company VARCHAR(150) PRIMARY KEY, code VARCHAR(40) UNIQUE)");
    await db.query("CREATE TABLE IF NOT EXISTS company_code_aliases (code VARCHAR(40) PRIMARY KEY, company VARCHAR(150) NOT NULL)");
    await db.query("CREATE TABLE IF NOT EXISTS booth_public_codes (booth_id BIGINT PRIMARY KEY, invite_code CHAR(6) NOT NULL UNIQUE, deal_code CHAR(6) NOT NULL UNIQUE)");
    await db.query("CREATE TABLE IF NOT EXISTS exhibitor_attributions (application_id BIGINT PRIMARY KEY, booth_id BIGINT NOT NULL, invite_code CHAR(6) NOT NULL, created TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
    const [allBooths]: any = await db.query('SELECT id,name FROM booths');
    for (const row of allBooths) {
      await ensureBoothPublicCodes(row.id);
      await ensureCompanyCode(row.name);
    }
  }
  async companyCode(name:string) {
    return ensureCompanyCode(name);
  }
  @Get('activity')
  async activity() {
    const [prizes]: any = await db.query(
      'SELECT id,pool,name,remaining,total,prize_date FROM prizes ORDER BY id',
    );
    const [rates]: any = await db.query('SELECT * FROM prize_rates');
    const images = new Map(system.query('SELECT id,url FROM prize_images').map(row=>[row.id,row.url]));
    const descriptions = new Map(system.query('SELECT id,description FROM prize_details').map(row=>[row.id,row.description]));
    for (const prize of prizes as any[]) Object.assign(prize,{image:images.get(prize.id)||'',description:descriptions.get(prize.id)||''});
    const settings=system.settings();
    const fence = pavilionFence();
    return {
      prizes,
      rates,
      settings: {
        start: settings.start,
        end: settings.end,
        appearance: settings.appearance,
        drawSchedules: settings.drawSchedules,
        dailyLimit: settings.dailyLimit,
        venueLatitude: fence.latitude,
        venueLongitude: fence.longitude,
        venueRadius: fence.radius,
        venueMinAccuracy: fence.minAccuracy,
      },
    };
  }
  @Post('track')
  track(@Body() b:any) {
    if (!/^[a-f0-9-]{36}$/i.test(b.visitor || '') || !['landing','invite_open','share_copy','register_start'].includes(b.event)) throw new BadRequestException('无效事件');
    system.run('INSERT INTO journey_events(visitor,event) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM journey_events WHERE visitor=? AND event=?)',[b.visitor,b.event,b.visitor,b.event]);
    return {ok:true};
  }
  @Get('state')
  async state(@Headers('authorization') authorization:string) {
    const session=system.query('SELECT * FROM sessions WHERE token=? AND expires>?',[authorization?.replace('Bearer ','') || '',Date.now()])[0];
    if (!session) throw new UnauthorizedException();
    const [applications]=await db.query('SELECT a.*,u.name,u.phone,ad.company,ad.latest_submission FROM applications a JOIN users u ON u.id=a.user_id LEFT JOIN applicant_details ad ON ad.user_id=u.id ORDER BY a.id DESC');
    const [booths]=await db.query("SELECT b.*, u.phone contact_phone, bd.booth_number, (SELECT COUNT(*) FROM transactions t WHERE t.booth_id=b.id AND t.status = 'confirmed') used FROM booths b JOIN users u ON u.id=b.owner_id LEFT JOIN booth_details bd ON bd.booth_id=b.id");
    const [transactions]=await db.query('SELECT t.*,u.name,u.phone,b.name booth FROM transactions t JOIN users u ON u.id=t.buyer_id JOIN booths b ON b.id=t.booth_id ORDER BY t.id DESC');
    const [checkins]=await db.query('SELECT user_id,checkin_date FROM checkins');
    const [coupons]=await db.query('SELECT * FROM coupons ORDER BY id DESC');
    const [prizes]=await db.query('SELECT * FROM prizes ORDER BY id');
    const [draws]=await db.query('SELECT d.*,u.name,p.name prize,r.id redeemed FROM draws d JOIN users u ON u.id=d.user_id LEFT JOIN prizes p ON p.id=d.prize_id LEFT JOIN redemptions r ON r.draw_id=d.id ORDER BY d.id DESC');
    const [invitations]=await db.query('SELECT i.*,u.name invitee,v.name inviter,a.status FROM invitations i JOIN users u ON u.id=i.invitee_id JOIN users v ON v.id=i.inviter_id JOIN applications a ON a.user_id=i.invitee_id ORDER BY i.id DESC');
    const [files]=await db.query('SELECT id,application_id FROM application_files');
    const images = new Map(system.query('SELECT id,url FROM prize_images').map(row=>[row.id,row.url]));
    const descriptions = new Map(system.query('SELECT id,description FROM prize_details').map(row=>[row.id,row.description]));
    for (const prize of prizes as any[]) Object.assign(prize,{image:images.get(prize.id)||'',description:descriptions.get(prize.id)||''});
    const [releases] = await db.query(
      'SELECT * FROM daily_releases ORDER BY day DESC',
    );
    if (['admin','merchant','reviewer'].includes(session.role)) {
      const [codes]:any=await db.query('SELECT * FROM company_codes');
      const lookup=new Map(codes.map((r:any)=>[r.company,r.code]));
      for (const booth of booths as any[]) {
        booth.code = lookup.get(booth.name) || (await this.companyCode(booth.name));
        booth.inviteCode = booth.code;
        booth.dealCode = booth.code;
      }
    }
    const result: any = {
      checkins: session.role === 'buyer' ? (checkins as any[]).filter((c:any)=>c.user_id===session.user_id) : [],
      staffRole: ["admin","reviewer"].includes(session.role) ? session.role : undefined,
      files,
      applications,
      booths,
      transactions,
      coupons,
      prizes,
      draws,
      invitations,
      settings: system.settings(),
      releases: session.role === 'admin' ? releases : [],
      rates: await db.query('SELECT * FROM prize_rates').then((r: any) => r[0]),
    };
    if (session.role==='admin') {
      [result.staff]=await db.query("SELECT name,phone,role FROM users WHERE role IN ('admin','reviewer')");
    }
    if (['admin','reviewer'].includes(session.role)) {
      [result.history]=await db.query("SELECT h.*,u.name reviewer FROM review_history h LEFT JOIN users u ON h.actor=u.id ORDER BY h.created DESC, h.revision DESC");
      [result.evidence]=await db.query("SELECT transaction_id,parsed,reason,1 AS current FROM evidence UNION ALL SELECT transaction_id,parsed,reason,0 AS current FROM failed_evidence");
      [result.reviewedFiles]=await db.query("SELECT * FROM reviewed_files");
    }
    if (session.role === 'buyer') {
      result.applications = (applications as any[]).filter(
        (a) => a.user_id === session.user_id,
      );
      result.coupons = (coupons as any[]).filter(
        (a) => a.user_id === session.user_id,
      );
      result.transactions = (transactions as any[]).filter(
        (a) => a.buyer_id === session.user_id,
      );
      result.draws = (draws as any[]).filter(
        (a) => a.user_id === session.user_id,
      );
      result.invitations = (invitations as any[]).filter(
        (a) => a.inviter_id === session.user_id,
      );
      result.booths = [];
      const [attr]: any = await db.query(
        'SELECT a.booth_id, a.invite_code, b.name booth FROM exhibitor_attributions a JOIN booths b ON b.id=a.booth_id JOIN applications ap ON ap.id=a.application_id WHERE ap.user_id=?',
        [session.user_id],
      );
      result.exhibitorAttribution = attr[0] || null;
      const txList = result.transactions || [];
      let buyerEvidence: any[] = [];
      if (txList.length) {
        const [ev]: any = await db.query(
          `SELECT transaction_id,parsed,reason,1 AS current FROM evidence WHERE transaction_id IN (${txList.map(() => '?').join(',')})`,
          txList.map((t: any) => t.id),
        );
        buyerEvidence = ev;
      }
      result.transactions = txList.map((t: any) => {
        const evidence = buyerEvidence.find((e: any) => e.transaction_id === t.id);
        const verify = verifyLabelFromTransaction(t, evidence);
        return {
          ...t,
          verifyStatus: verify.status,
          verifyReason: verify.reason,
          couponIssued: t.status === 'confirmed',
        };
      });
    }
    if (session.role === 'merchant') {
      const ids = (booths as any[])
        .filter((a) => a.owner_id === session.user_id)
        .map((a) => a.id);
      result.booths = (booths as any[]).filter((a) => ids.includes(a.id));
      result.transactions = (transactions as any[]).filter((a) =>
        ids.includes(a.booth_id),
      );
      result.applications = [];
      result.coupons = [];
      result.draws = [];
      result.invitations = [];
    }
    const appIds = new Set(result.applications.map((a: any) => a.id));
    result.files = (files as any[]).filter((a) =>
      appIds.has(a.application_id),
    );
    result.excluded =
      session.role === 'admin' ? system.query('SELECT * FROM excluded') : [];
    if (session.role === 'admin') {
      const [redemptions] = await db.query(
        'SELECT r.draw_id,r.created_at,u.name operator FROM redemptions r JOIN users u ON u.id=r.operator_id',
      );
      result.redemptions = redemptions;
      const [signed]: any = await db.query(
        "SELECT COUNT(DISTINCT c.user_id) n FROM checkins c JOIN applications a ON a.user_id=c.user_id WHERE a.status='approved'",
      );
      result.funnel = {
        visits: system.query(
          "SELECT COUNT(DISTINCT visitor) n FROM journey_events WHERE event='landing'",
        )[0].n,
        inviteOpens: system.query(
          "SELECT COUNT(DISTINCT visitor) n FROM journey_events WHERE event='invite_open'",
        )[0].n,
        registrations: (applications as any[]).length,
        approved: (applications as any[]).filter((a) => a.status === 'approved')
          .length,
        arrived: signed[0].n,
        invited: (invitations as any[]).length,
        invitedApproved: (invitations as any[]).filter(
          (i) => i.status === 'approved',
        ).length,
      };
    }
    result.events =
      session.role === 'admin'
        ? system.query('SELECT * FROM events ORDER BY id DESC LIMIT 200')
        : [];
    result.paper = ['admin', 'checkin'].includes(session.role)
      ? system.query('SELECT * FROM paper')
      : [];
    result.followups = ['admin', 'redeemer'].includes(session.role)
      ? system.query('SELECT * FROM followups')
      : [];
    return result;
  }
  @Post('login')
  async login(@Body() b: any) {
    if (!/^1\d{10}$/.test(b.phone || '')) throw new UnauthorizedException('账号或密码错误');
    const now = Date.now();
    const attempt = system.query('SELECT * FROM login_attempts WHERE phone=?',[b.phone])[0];
    const failures = attempt?.until_ms > now ? attempt.failures : 0;
    if (failures >= 5) throw new UnauthorizedException('登录已锁定，请稍后再试');
    const [users]: any = await db.query('SELECT id,name,role FROM users WHERE phone=?',[b.phone]);
    const userRecord=users[0];
    const stored=userRecord && system.query('SELECT * FROM staff_passwords WHERE user_id=?',[userRecord.id])[0];
    const actual=stored && typeof b.password==='string' ? scryptSync(b.password,stored.salt,64) : null;
    const valid=stored ? !!actual && timingSafeEqual(actual,Buffer.from(stored.digest,'hex')) : b.password === (process.env.CARNIVAL_PASSWORD || 'Carnival2027!');
    if (!userRecord || !valid) {
      system.run('INSERT OR REPLACE INTO login_attempts VALUES (?,?,?)',[b.phone,failures+1,now+15*60000]);
      throw new UnauthorizedException('账号或密码错误');
    }
    system.run('DELETE FROM login_attempts WHERE phone=?',[b.phone]);
    const user = users[0],
      token = randomUUID();
    system.run('INSERT INTO sessions VALUES (?,?,?,?)', [
      token,
      user.id,
      user.role,
      Date.now() + 86400000,
    ]);
    return { token, ...user };
  }

  /** 小程序 → H5 身份交接（买家免登入口，不用 POST /register） */
  @Post('auth/miniprogram')
  async miniprogramAuth(@Body() b: any) {
    const phone = String(b.phone || '').trim();
    if (!/^1\d{10}$/.test(phone))
      throw new BadRequestException('请提供小程序授权后的手机号');
    if (
      system.query('SELECT phone FROM excluded WHERE phone=?', [phone]).length
    )
      throw new BadRequestException('该号码不具备买家资格');
    const dev =
      process.env.CARNIVAL_MP_DEV === '1' ||
      process.env.CARNIVAL_MP_DEV === 'true';
    if (!dev && !b.jsCode && !b.mpSession)
      throw new BadRequestException('请提供小程序登录态 jsCode 或 mpSession');
    const [users]: any = await db.query(
      'SELECT id,name,role FROM users WHERE phone=?',
      [phone],
    );
    let user = users[0];
    if (!user) {
      const name = String(b.name || '微信用户').trim().slice(0, 40) || '微信用户';
      const [created]: any = await db.query(
        "INSERT INTO users(name,phone,role) VALUES (?,?, 'buyer')",
        [name, phone],
      );
      user = { id: created.insertId, name, role: 'buyer' };
    } else if (user.role !== 'buyer') {
      throw new BadRequestException('该手机号已绑定非买家账号');
    }
    const token = randomUUID();
    system.run('INSERT INTO sessions VALUES (?,?,?,?)', [
      token,
      user.id,
      'buyer',
      Date.now() + 86400000,
    ]);
    const [apps]: any = await db.query(
      'SELECT id,status,review_note FROM applications WHERE user_id=?',
      [user.id],
    );
    return {
      token,
      userId: user.id,
      role: 'buyer',
      phone,
      name: user.name,
      application: apps[0] || null,
    };
  }

  @Post('lookup-invite-code')
  async lookupInviteCode(@Body() b: any) {
    const code = String(b.inviteCode || '')
      .trim()
      .toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code))
      throw new BadRequestException('请输入 6 位展商专属码');
    const [rows]: any = await db.query(
      'SELECT b.id,b.name FROM booths b JOIN booth_public_codes c ON c.booth_id=b.id JOIN company_codes k ON k.company=b.name WHERE k.code=? OR c.invite_code=? ORDER BY b.id',
      [code, code],
    );
    if (!rows.length) throw new BadRequestException('展商专属码无效');
    return { valid: true, boothId: rows[0].id, boothName: rows[0].name, inviteCode: code };
  }

  @Post('lookup-deal-code')
  async lookupDealCode(@Body() b: any) {
    const resolved = await resolveDealCodeInput(
      String(b.dealCode || b.code || ''),
    );
    return { valid: true, ...resolved };
  }

  /** 免登态报名（credential / sector 见文档示例） */
  @Post('buyer/application')
  async buyerApplication(@Body() b: any) {
    const userId = Number(b.userId);
    if (!Number.isFinite(userId)) throw new BadRequestException('买家身份无效');
    const name = String(b.name || '').trim();
    const company = String(b.company || '').trim();
    if (!name || !company || company.length > 150)
      throw new BadRequestException('请填写姓名与企业或门店名');
    const credential = String(b.credential || b.credentialNumber || '').trim();
    const sector = String(b.sector || '专业美容院线').trim().slice(0, 80);
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [apps]: any = await c.query(
        'SELECT * FROM applications WHERE user_id=? FOR UPDATE',
        [userId],
      );
      if (apps.length) {
        const status = apps[0].status;
        if (status === 'approved')
          throw new BadRequestException('您已通过审核，无需重复报名');
        if (status === 'pending')
          throw new BadRequestException('已提交，请等待审核');
        if (!['rejected', 'supplement'].includes(status))
          throw new BadRequestException('当前状态不可重新报名');
        await c.query(
          "UPDATE applications SET status='pending', sector=?, credential_number=?, submissions=submissions+1, review_note='' WHERE id=?",
          [sector, credential || apps[0].credential_number, apps[0].id],
        );
        await c.query(
          'UPDATE applicant_details SET company=?, latest_submission=CURRENT_TIMESTAMP WHERE user_id=?',
          [company, userId],
        );
        await c.commit();
        return { ok: true, applicationId: apps[0].id, status: 'pending' };
      }
      await c.query(
        'INSERT INTO applications(user_id,sector,credential_number) VALUES (?,?,?)',
        [userId, sector, credential || `MP-${userId}`],
      );
      const [created]: any = await c.query(
        'SELECT id FROM applications WHERE user_id=?',
        [userId],
      );
      await c.query('INSERT INTO applicant_details(user_id,company) VALUES (?,?)', [
        userId,
        company,
      ]);
      await c.query('UPDATE users SET name=? WHERE id=?', [name, userId]);
      const inviteCode = String(b.inviteCode || '')
        .trim()
        .toUpperCase();
      if (inviteCode) {
        const [booth]: any = await c.query(
          'SELECT b.id booth_id FROM booths b JOIN booth_public_codes c ON c.booth_id=b.id JOIN company_codes k ON k.company=b.name WHERE k.code=? OR c.invite_code=? ORDER BY b.id',
          [inviteCode, inviteCode],
        );
        if (!booth.length) throw new BadRequestException('展商邀约码无效');
        await c.query(
          'INSERT INTO exhibitor_attributions(application_id,booth_id,invite_code) VALUES (?,?,?)',
          [created[0].id, booth[0].booth_id, inviteCode],
        );
      }
      if (b.inviterId != null) {
        const [valid]: any = await c.query(
          "SELECT id FROM applications WHERE user_id=? AND status='approved'",
          [b.inviterId],
        );
        if (valid.length)
          await c.query(
            'INSERT INTO invitations(inviter_id,invitee_id) VALUES (?,?)',
            [b.inviterId, userId],
          );
      }
      await c.commit();
      return { ok: true, applicationId: created[0].id, status: 'pending' };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }

  /** 买家提交成交资料：识别、核验、通过即发成交券 */
  @Post('buyer/deal')
  async buyerDeal(@Body() b: any) {
    const userId = Number(b.userId);
    const amount = Number(b.amount);
    if (!Number.isFinite(amount) || amount < 500)
      throw new BadRequestException('成交金额须达到 500 元');
    if (
      !/^data:image\/(png|jpeg|webp);base64,/.test(b.image || '') ||
      b.image.length > 3000000
    )
      throw new BadRequestException('请上传 2MB 以内的交易凭证');

    const resolved = await resolveDealCodeInput(
      String(b.dealCode || b.exhibitorCode || b.code || ''),
    );
    const [boothRows]: any = await db.query('SELECT b.* FROM booths b WHERE b.id=?', [
      resolved.boothId,
    ]);
    if (!boothRows.length) throw new BadRequestException('成交展商码无效');
    const booth = boothRows[0];

    const bytes = Buffer.from(b.image.split(',')[1], 'base64');
    const digest = createHash('sha256').update(bytes).digest('hex');
    await mkdir('materials', { recursive: true });
    const imagePath = 'materials/' + digest;
    await writeFile(imagePath, bytes);
    const parsed = await runOcr(imagePath);
    const matches = matchTransactionReceipt(parsed, booth.name, amount);
    const reason = matches ? '' : '凭证中的企业或成交金额与填写内容不符';

    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [users]: any = await c.query(
        "SELECT id FROM users WHERE id=? AND role='buyer'",
        [userId],
      );
      if (!users.length) throw new BadRequestException('买家身份无效');
      const [taken]: any = await c.query(
        'SELECT transaction_id FROM evidence WHERE digest=?',
        [digest],
      );
      if (taken.length)
        throw new BadRequestException('该交易凭证已用于其他开单');

      const [existing]: any = await c.query(
        'SELECT id,status FROM transactions WHERE booth_id=? AND buyer_id=? FOR UPDATE',
        [booth.id, userId],
      );
      let txId: number;
      if (existing.length && existing[0].status === 'confirmed') {
        await c.rollback();
        return {
          transactionId: existing[0].id,
          verifyStatus: '通过',
          reason: '',
          couponIssued: true,
          duplicate: true,
        };
      }
      if (existing.length) {
        txId = existing[0].id;
        await c.query(
          "UPDATE transactions SET amount=?, status='pending' WHERE id=?",
          [amount, txId],
        );
        await c.query('DELETE FROM evidence WHERE transaction_id=?', [txId]);
      } else {
        const [ins]: any = await c.query(
          'INSERT INTO transactions(booth_id,buyer_id,amount) VALUES (?,?,?)',
          [booth.id, userId, amount],
        );
        txId = ins.insertId;
      }
      await c.query(
        'INSERT INTO evidence(transaction_id,digest,image_path,parsed,reason) VALUES (?,?,?,?,?)',
        [txId, digest, imagePath, parsed, reason],
      );

      let verifyStatus = matches ? '通过' : '不通过';
      let couponIssued = false;
      if (matches) {
        const [filled]: any = await c.query(
          "SELECT COUNT(*) n FROM transactions WHERE booth_id=? AND status='confirmed' AND id!=?",
          [booth.id, txId],
        );
        if (filled[0].n >= booth.quota)
          throw new BadRequestException('该展位成交发放额度已满');
        await c.query(
          "UPDATE transactions SET status='confirmed',confirmed_at=NOW() WHERE id=?",
          [txId],
        );
        await c.query(
          "INSERT INTO coupons(user_id,type,source_type,source_id) VALUES (?,'transaction','transaction',?)",
          [userId, txId],
        );
        couponIssued = true;
      } else {
        await c.query("UPDATE transactions SET status='cancelled' WHERE id=?", [
          txId,
        ]);
      }
      await c.commit();
      return {
        transactionId: txId,
        verifyStatus,
        reason,
        couponIssued,
        parsedExcerpt: parsed.slice(0, 200),
      };
    } catch (e: any) {
      await c.rollback();
      if (e.code === 'ER_DUP_ENTRY')
        throw new BadRequestException('该展位成交记录已存在');
      throw e;
    } finally {
      c.release();
    }
  }

  @Post('staff')
  async staff(@Body() b:any) {
    if (!/^1\d{10}$/.test(b.phone || '') || !String(b.name || '').trim() || typeof b.password!=='string' || b.password.length<8 || !['admin','reviewer'].includes(b.role)) throw new BadRequestException('请填写姓名、手机号、至少8位密码及岗位');
    const [existing]:any=await db.query('SELECT id,role FROM users WHERE phone=?',[b.phone]);
    if (existing.length) throw new BadRequestException('该手机号已登记');
    const [created]:any=await db.query("INSERT INTO users(name,phone,role) VALUES (?,?,?)",[String(b.name).trim(),b.phone,b.role]);
    const salt=randomBytes(16).toString('hex');
    system.run('INSERT INTO staff_passwords VALUES (?,?,?)',[created.insertId,salt,scryptSync(b.password,salt,64).toString('hex')]);
    return {ok:true};
  }
  @Post('exclude')
  exclude(@Body() b: any) {
    if (!/^1\d{10}$/.test(b.phone || ''))
      throw new BadRequestException('手机号无效');
    if (b.remove) system.run('DELETE FROM excluded WHERE phone=?', [b.phone]);
    else
      system.run('INSERT OR REPLACE INTO excluded VALUES (?,?)', [
        b.phone,
        String(b.reason || '工作人员或展商'),
      ]);
    return { ok: true };
  }
  @Post('settings')
  async settings(@Body() b: any) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(b.start) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(b.end) ||
      b.start > b.end
    )
      throw new BadRequestException('日期无效');
    if (b.areaRate !== undefined && (!Number.isFinite(b.areaRate) || b.areaRate<=0)) throw new BadRequestException("面积换算系数无效");
    if (b.drawSchedules !== undefined && (!Array.isArray(b.drawSchedules) || b.drawSchedules.some((r:any) => !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.close) || r.open >= r.close) || new Set(b.drawSchedules.map((r:any)=>r.date)).size !== b.drawSchedules.length)) throw new BadRequestException('请填写不重复的日期和有效开放时段');
    const previous = system.settings();
    for (const key of ['inviteLimit','dailyLimit']) {
      if (b[key] !== undefined && (!Number.isSafeInteger(b[key]) || b[key] < 0)) throw new BadRequestException('次数上限须为非负整数');
    }
    const releaseStart = Number(b.releaseStart ?? previous.releaseStart ?? 540),
      releaseEnd = Number(b.releaseEnd ?? previous.releaseEnd ?? 1020);
    const simulationMinute = Number(
      b.simulationMinute ?? previous.simulationMinute ?? 720,
    );
    if (
      ![releaseStart, releaseEnd, simulationMinute].every(Number.isInteger) ||
      releaseStart < 0 ||
      releaseEnd > 1440 ||
      releaseStart >= releaseEnd ||
      simulationMinute < 0 ||
      simulationMinute >= 1440
    )
      throw new BadRequestException('请检查释放起止时间');
    const appearance = b.appearance == null ? previous.appearance : {
      title: String(b.appearance.title || '').trim().slice(0, 30),
      banner: imageUrl(b.appearance.banner),
      color: String(b.appearance.color || ''),
      drawLabel: String(b.appearance.drawLabel || '').trim().slice(0, 18),
    };
    if (appearance?.color && !/^#[0-9a-f]{6}$/i.test(appearance.color))
      throw new BadRequestException('主题色须为六位十六进制颜色');
    system.saveSettings({
      ...previous,
      ...b,
      appearance,
      releaseStart,
      releaseEnd,
      simulationMinute,
    });
    return { ok: true };
  }
  @Post('followup')
  async followup(@Body() b: any) {
    const note = String(b.note || '').trim();
    if (!note) throw new BadRequestException('请填写回访记录');
    const [winners]: any = await db.query(
      'SELECT id FROM draws WHERE id=? AND prize_id IS NOT NULL', [b.id],
    );
    if (!winners.length) throw new BadRequestException('中奖记录不存在');
    system.run('INSERT OR REPLACE INTO followups VALUES (?,?,?)', [
      b.id,
      note,
      String(b.status || '待回访'),
    ]);
    return { ok: true };
  }
  @Post('paper')
  async paper(@Body() b: any) {
    if (!/^[A-Za-z0-9-]{3,60}$/.test(b.number || ''))
      throw new BadRequestException('请输入纸单编号');
    const prior = system.query('SELECT * FROM paper WHERE number=?', [
      b.number,
    ])[0];
    if (prior) return { ok: true, record: prior, duplicate: true };
    let record: any;
    if (b.kind === 'qualification') {
      const [signed]: any = await db.query(
        'SELECT id FROM checkins WHERE user_id=? AND checkin_date=CURDATE()',
        [b.userId],
      );
      record =
        signed[0] ||
        (await this.checkin({ userId: b.userId, operatorId: b.operatorId }));
    } else {
      if (!b.signed) throw new BadRequestException('请确认纸单已有双方签名');
      const [users]: any = await db.query(
        'SELECT id FROM users WHERE phone=?',
        [b.phone],
      );
      if (!users.length) throw new BadRequestException('买家未登记');
      let [rows]: any = await db.query(
        'SELECT id,status FROM transactions WHERE booth_id=? AND buyer_id=?',
        [b.boothId, users[0].id],
      );
      if (!rows.length || rows[0].status === 'cancelled') {
        await this.transaction(b);
        [rows] = await db.query(
          'SELECT id FROM transactions WHERE booth_id=? AND buyer_id=?',
          [b.boothId, users[0].id],
        );
      }
      record = await this.confirm({ id: rows[0].id, userId: users[0].id });
    }
    system.run('INSERT OR IGNORE INTO paper VALUES (?,?,?,?)', [
      b.number,
      b.kind,
      b.userId || 0,
      record?.id || 0,
    ]);
    return { ok: true };
  }
  @Post('simulate')
  async simulate(@Body() b: any) {
    if (!system.settings().simulation)
      throw new BadRequestException('请先启用模拟模式');
    if (b.kind === 'gate') return this.checkin(b);
    if (b.kind === 'sms')
      return {
        ok: true,
        sample: '【万有引力嘉年华】资格审核已通过，请凭个人资格码到场签到。',
        code: '123456',
      };
    throw new BadRequestException('请选择短信或闸机模拟');
  }
  @Post('cancel')
  async cancel(@Body() b: any) {
    const [r]: any = await db.query(
      "UPDATE transactions SET status='cancelled' WHERE id=? AND status='pending'",
      [b.id],
    );
    if (!r.affectedRows) throw new BadRequestException('只能取消未确认交易');
    return { ok: true };
  }
  @Post('quota')
  async quota(@Body() b: any) {
    if (!Number.isInteger(b.quota) || b.quota < 0)
      throw new BadRequestException('配额须为非负整数');
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [booths]: any = await c.query(
        'SELECT id FROM booths WHERE id=? FOR UPDATE',
        [b.id],
      );
      const [used]: any = await c.query(
        "SELECT COUNT(*) n FROM transactions WHERE booth_id=? AND status='confirmed'",
        [b.id],
      );
      if (!booths.length || used[0].n > b.quota)
        throw new BadRequestException('配额不能低于已确认成交笔数');
      await c.query('UPDATE booths SET quota=? WHERE id=?', [b.quota, b.id]);
      await c.commit();
      return { ok: true };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  @Get('material/:id')
  async material(@Param('id') id: string) {
    const [rows]: any = await db.query(
      'SELECT file_path FROM application_files WHERE id=?',
      [id],
    );
    if (!rows.length) throw new BadRequestException('材料不存在');
    return { image: await readFile(rows[0].file_path, 'utf8') };
  }
  @Post('supplement')
  async supplement(@Body() b: any) {
    return this.persistMaterial(b, true);
  }
  private async persistMaterial(b: any, resubmit: boolean) {
    if (
      typeof b.image !== 'string' ||
      !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.image) ||
      b.image.length > 3000000
    )
      throw new BadRequestException('请选择 2 MB 以内的图片');
    const c = await db.getConnection();
    const path = 'materials/' + randomUUID();
    let written = false;
    try {
      await c.beginTransaction();
      const [apps]: any = await c.query(
        'SELECT * FROM applications WHERE user_id=? FOR UPDATE',
        [b.userId],
      );
      const a = apps[0];
      if (
        !a ||
        (resubmit
          ? !['rejected','supplement'].includes(a.status)
          : a.status !== 'pending')
      )
        throw new BadRequestException('当前状态无法提交材料');
      await mkdir('materials', { recursive: true });
      await writeFile(path, b.image);
      written = true;
      await c.query(
        'INSERT INTO application_files(application_id,file_path) VALUES (?,?)',
        [a.id, path],
      );
      if (resubmit) await c.query("UPDATE applicant_details SET latest_submission=CURRENT_TIMESTAMP WHERE user_id=?",[b.userId]);
      if (resubmit)
        await c.query(
          "UPDATE applications SET status='pending',submissions=submissions+1 WHERE id=?",
          [a.id],
        );
      await c.commit();
      return { ok: true };
    } catch (e) {
      await c.rollback();
      if (written) await unlink(path);
      throw e;
    } finally {
      c.release();
    }
  }
  @Post('material')
  upload(@Body() b: any) {
    return this.persistMaterial(b, false);
  }
  @Post('register')
  async register(@Body() b: any) {
    if (
      system.query('SELECT phone FROM excluded WHERE phone=?', [b.phone || ''])
        .length
    )
      throw new BadRequestException('该号码不具备买家资格');
    if (!b.name || !b.company || String(b.company).trim().length>150 || !/^1\d{10}$/.test(b.phone || '') || !b.credential)
      throw new BadRequestException('请填写姓名、企业或门店名、手机号和凭证编号');
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [existing]: any = await c.query(
        'SELECT id FROM users WHERE phone=?',
        [b.phone],
      );
      if (existing.length) throw new BadRequestException('该手机号已登记');
      const [u]: any = await c.query(
        "INSERT INTO users(name,phone,role) VALUES (?,?,'buyer')",
        [b.name, b.phone],
      );
      await c.query(
        'INSERT INTO applications(user_id,sector,credential_number) VALUES (?,?,?)',
        [u.insertId, b.sector || '专业美容院线', b.credential],
      );
      const inviteCode = String(b.inviteCode || '')
        .trim()
        .toUpperCase();
      const [appRow]: any = await c.query(
        'SELECT id FROM applications WHERE user_id=?',
        [u.insertId],
      );
      if (inviteCode && appRow.length) {
        const [booth]: any = await c.query(
          'SELECT b.id booth_id FROM booths b JOIN booth_public_codes c ON c.booth_id=b.id JOIN company_codes k ON k.company=b.name WHERE k.code=? OR c.invite_code=? ORDER BY b.id',
          [inviteCode, inviteCode],
        );
        if (!booth.length) throw new BadRequestException('展商邀约码无效');
        await c.query(
          'INSERT INTO exhibitor_attributions(application_id,booth_id,invite_code) VALUES (?,?,?)',
          [appRow[0].id, booth[0].booth_id, inviteCode],
        );
      }
      if (b.inviterId != null) {
        const [valid]: any = await c.query(
          "SELECT id FROM applications WHERE user_id=? AND status='approved' FOR UPDATE",
          [b.inviterId],
        );
        if (!valid.length)
          throw new BadRequestException('邀请人资格无效，请核对邀请链接');
        await c.query(
          'INSERT INTO invitations(inviter_id,invitee_id) VALUES (?,?)',
          [b.inviterId, u.insertId],
        );
      }
      await c.query('INSERT INTO applicant_details(user_id,company) VALUES (?,?)',[u.insertId,String(b.company || '').trim()]);
      const token = randomUUID();
      system.run('INSERT INTO sessions VALUES (?,?,?,?)', [
        token,
        u.insertId,
        'buyer',
        Date.now() + 86400000,
      ]);
      await c.commit();
      return { id: u.insertId, token, role: 'buyer', name: b.name };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  @Post('review')
  async review(@Body() b: any) {
    if (b.status === 'approved' &&
        !['材料完整清晰', '凭证真实性', '去重与名单核对'].every(step => b.checks?.[step] === '通过'))
      throw new BadRequestException('通过前须完成三项人工核验');
    if (!['approved', 'supplement', 'rejected'].includes(b.status))
      throw new BadRequestException('审核状态错误');
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [apps]: any = await c.query(
        'SELECT * FROM applications WHERE id=? FOR UPDATE',
        [b.id],
      );
      if (!apps.length) throw new BadRequestException('登记记录不存在');
      const application = apps[0];
      if (application.status !== 'pending')
        throw new BadRequestException('该申请不在待审核队列，请刷新记录');
      if (b.submissions != null && Number(b.submissions) !== application.submissions)
        throw new BadRequestException('材料已更新，请重新查看后审核');
      const note = typeof b.note === 'string' ? b.note.trim() : '';
      if (b.status !== 'approved' && !note)
        throw new BadRequestException('请填写补件要求或驳回原因');
      if (b.status === 'approved') {
        const [persons]: any = await c.query(
          'SELECT phone,role FROM users WHERE id=?',
          [apps[0].user_id],
        );
        if (
          persons[0].role !== 'buyer' ||
          system.query('SELECT phone FROM excluded WHERE phone=?', [
            persons[0].phone,
          ]).length
        )
          throw new BadRequestException('该用户属于排除名单');
        const [duplicates]: any = await c.query(
          "SELECT id FROM applications WHERE credential_number=? AND user_id!=? AND status='approved'",
          [apps[0].credential_number, apps[0].user_id],
        );
        if (duplicates.length)
          throw new BadRequestException('同一凭证已有通过记录');
      }
      await c.query(
        'UPDATE applications SET status=?,review_note=? WHERE id=?',
        [b.status, note, b.id],
      );
      await c.query("INSERT INTO reviewed_files(application_id,revision,file_id) SELECT application_id,?,id FROM application_files WHERE application_id=?",[application.submissions,application.id]);
      await c.query("INSERT INTO review_history(application_id,revision,decision,note,actor) VALUES (?,?,?,?,?)",[application.id,application.submissions,b.status,note,b.operatorId]);
      if (b.status === 'approved') {
        await c.query("INSERT IGNORE INTO coupons(user_id,type,source_type,source_id) VALUES (?,'qualification','approval',?)",[application.user_id,application.id]);
        const [links]: any = await c.query(
          'SELECT * FROM invitations WHERE invitee_id=? AND rewarded_at IS NULL FOR UPDATE',
          [apps[0].user_id],
        );
        const link = links[0];
        if (link) {
          await c.query(
            'SELECT id FROM users WHERE id IN (?,?) ORDER BY id FOR UPDATE',
            [link.inviter_id, link.invitee_id],
          );
          for (const userId of [link.inviter_id]) {
            const [earned]: any = await c.query(
              "SELECT id FROM coupons WHERE user_id=? AND source_type='invite' FOR UPDATE",
              [userId],
            );
            if (earned.length < (system.settings().inviteLimit ?? 3))
              await c.query(
                "INSERT INTO coupons(user_id,type,source_type,source_id) VALUES (?,'qualification','invite',?)",
                [userId, link.id],
              );
          }
          await c.query('UPDATE invitations SET rewarded_at=NOW() WHERE id=?', [
            link.id,
          ]);
        }
      }
      await c.commit();
      return { ok: true };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  @Get('venue-gate')
  venueGate() {
    return system.query('SELECT latitude,longitude,radius,link,code,day FROM venue_gate WHERE id=1')[0] || null;
  }
  @Post('venue-gate')
  saveGate(@Body() b: any) {
    if (!this.coordinatesValid(b) || !Number.isInteger(b.radius) || b.radius < 1 || b.radius > 5000)
      throw new BadRequestException('请填写有效经纬度和 1 至 5000 米的签到半径');
    let link: URL;
    try { link = new URL(b.link); } catch { throw new BadRequestException('买家端地址无效'); }
    if (!(link.protocol === 'https:' || (link.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(link.hostname))) || link.username || link.password)
      throw new BadRequestException('请使用买家端 HTTPS 地址或本机测试地址');
    link.search = '';
    link.hash = '';
    const code = randomUUID();
    const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    system.run('INSERT OR REPLACE INTO venue_gate(id,latitude,longitude,radius,link,code,day) VALUES (1,?,?,?,?,?,?)',
      [b.latitude, b.longitude, b.radius, link.href, code, day]);
    return this.venueGate();
  }
  private coordinatesValid(b: any) {
    return Number.isFinite(b.latitude) && Math.abs(b.latitude) <= 90 &&
      Number.isFinite(b.longitude) && Math.abs(b.longitude) <= 180;
  }
  @Post('scan-checkin')
  async scanCheckin(@Body() b: any) {
    const gate = this.venueGate();
    const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    if (!gate || b.code !== gate.code || gate.day !== today)
      throw new BadRequestException('签到码无效或已过期，请重新扫描现场码');
    if (!this.coordinatesValid(b) || !Number.isFinite(b.accuracy) || b.accuracy <= 0 ||
        b.accuracy > gate.radius)
      throw new BadRequestException('定位精度不足，请重新定位或前往人工签到台');
    const radians = Math.PI / 180;
    const a = Math.sin((b.latitude - gate.latitude) * radians / 2) ** 2 +
      Math.cos(gate.latitude * radians) * Math.cos(b.latitude * radians) *
      Math.sin((b.longitude - gate.longitude) * radians / 2) ** 2;
    const distance = 12742000 * Math.asin(Math.sqrt(Math.min(1, a)));
    if (distance > gate.radius)
      throw new BadRequestException('当前位置超出签到范围，请到展馆现场再试');
    return this.checkin(b);
  }
  @Post('checkin')
  async checkin(@Body() b: any) {
    const setting = system.settings();
    const date = setting.simulation
      ? setting.date
      : new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    if (date < setting.start || date > setting.end)
      throw new BadRequestException('当前未在展会签到时间内');
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [a]: any = await c.query(
        "SELECT * FROM applications WHERE user_id=? AND status='approved'",
        [b.userId],
      );
      if (!a.length) throw new BadRequestException('请先通过资质审核');
      const [total]: any = await c.query(
        'SELECT COUNT(*) n FROM checkins WHERE user_id=?',
        [b.userId],
      );
      if (total[0].n >= 3) throw new BadRequestException('三日签到券已领满');
      const [r]: any = await c.query(
        'INSERT IGNORE INTO checkins(user_id,checkin_date,operator_id) VALUES (?,CURDATE(),?)',
        [b.userId, b.operatorId || 1],
      );
      if (!r.affectedRows) throw new BadRequestException('今日已签到');
      await c.commit();
      return { ok: true };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  @Get('evidence-image/:transactionId/:index')
  async evidenceImage(@Param('transactionId') transactionId:string,@Param('index') index:string) {
    const [rows]:any=await db.query("SELECT image_path FROM evidence WHERE transaction_id=? UNION ALL SELECT image_path FROM failed_evidence WHERE transaction_id=?",[transactionId,transactionId]);
    const file=rows[Number(index)]?.image_path;
    if (!file) throw new BadRequestException('凭证不存在');
    const bytes=await readFile(file);
    const mime=bytes[0]===0x89?'png':bytes[0]===0xff?'jpeg':'webp';
    return {image:'data:image/'+mime+';base64,'+bytes.toString('base64')};
  }
  @Get('leaderboard')
  async leaderboard() {
    const [rows]:any=await db.query("SELECT u.id,u.name,COUNT(*) total FROM invitations i JOIN applications a ON a.user_id=i.invitee_id AND a.status='approved' JOIN users u ON u.id=i.inviter_id GROUP BY u.id,u.name ORDER BY total DESC,u.id ASC");
    return rows.map((r:any)=>({name:r.name,total:r.total}));
  }
  @Post('lookup-code')
  async lookupCode(@Body() b:any) {
    const resolved = await resolveDealCodeInput(b.code);
    return {company:resolved.boothName};
  }
  @Post('booth-number')
  async boothNumber(@Body() b:any) {
    const number=String(b.number || '').trim();
    if (!number || number.length>100) throw new BadRequestException('请填写展位号');
    const [rows]:any=await db.query('SELECT id FROM booths WHERE id=?',[b.id]);
    if (!rows.length) throw new BadRequestException('展位不存在');
    await db.query('DELETE FROM booth_details WHERE booth_id=?',[b.id]);
    await db.query('INSERT INTO booth_details(booth_id,booth_number) VALUES (?,?)',[b.id,number]);
    return {ok:true};
  }
  @Post('new-booth')
  async newBooth(@Body() body: any) {
    const { boothId, code } = await this.saveBooth(body);
    return {
      ok: true,
      boothId,
      code,
      inviteCode: code,
      dealCode: code,
    };
  }
  @Post('import-booths')
  async importBooths(@Body() body: any) {
    if (!Array.isArray(body?.rows) || !body.rows.length || body.rows.length > 500)
      throw new BadRequestException('请提交 1 至 500 条展商记录');
    const results = [];
    for (const [index, row] of body.rows.entries()) {
      const line = index + 2;
      try {
        results.push({ line, ...await this.saveBooth(row, true) });
      } catch (error) {
        const message = error instanceof BadRequestException ? error.message : '保存失败，请重试此行';
        results.push({ line, status: 'failed', message });
      }
    }
    return { results };
  }
  @Post('preview-booth-import')
  async previewBoothImport(@Body() body: any) {
    const extension = typeof body?.extension === 'string' ? body.extension : '';
    const content = body?.content;
    const maxSize = 2 * 1024 * 1024;
    if (!['csv', 'txt', 'xls', 'xlsx', 'doc', 'docx'].includes(extension))
      throw new BadRequestException('请选择 CSV、Excel、TXT 或 Word 文件');
    if (typeof content !== 'string' || content.length > Math.ceil(maxSize / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(content))
      throw new BadRequestException('文件为空或超过 2 MB');
    const file = Buffer.from(content, 'base64');
    if (!file.length || file.length > maxSize)
      throw new BadRequestException('文件为空或超过 2 MB');
    try {
      return { rows: await parseBoothFile(file, extension) };
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '无法读取文件');
    }
  }
  private async saveBooth(body: any, skipExisting = false) {
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const boothNumber = typeof body?.boothNumber === 'string' ? body.boothNumber.trim() : '';
    const area = body?.area;
    if (!name || name.length > 150 || !boothNumber || boothNumber.length > 100)
      throw new BadRequestException('请填写有效的企业名称和展位号');
    if (!/^1\d{10}$/.test(phone))
      throw new BadRequestException('请填写正确的展商手机号');
    if (!Number.isFinite(area) || area < 0.01 || area > 999999.99)
      throw new BadRequestException('请填写有效的展位面积');
    const quota = Math.floor(area * (system.settings().areaRate ?? 4 / 9));
    if (!Number.isSafeInteger(quota) || quota < 0 || quota > 2147483647)
      throw new BadRequestException('展位发放额度超出允许范围');

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [owners]: any = await connection.query("SELECT id FROM users WHERE phone=? AND role='merchant'", [phone]);
      if (!owners.length) throw new BadRequestException('该手机号未登记为展商账号');
      const code = await companyCodeInTransaction(name, connection);
      if (skipExisting) {
        const [existing]: any = await connection.query('SELECT b.id FROM booths b JOIN booth_details d ON d.booth_id=b.id WHERE b.name=? AND d.booth_number=? FOR UPDATE', [name, boothNumber]);
        if (existing.length) {
          await connection.commit();
          return { boothId: existing[0].id, code, status: 'skipped' as const };
        }
      }
      const [created]: any = await connection.query('INSERT INTO booths(name,area,quota,owner_id) VALUES (?,?,?,?)', [name, area, quota, owners[0].id]);
      await connection.query('INSERT INTO booth_details(booth_id,booth_number) VALUES (?,?)', [created.insertId, boothNumber]);
      await ensureBoothPublicCodes(created.insertId, connection);
      await connection.commit();
      return { boothId: created.insertId, code, status: 'created' as const };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
  @Post('transaction')
  async transaction(@Body() b: any) {
    if (!Number.isFinite(Number(b.amount)) || Number(b.amount) < 500)
      throw new BadRequestException('成交金额须达到 500 元');
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(b.image || '') || b.image.length>3000000) throw new BadRequestException('请上传2MB以内的交易凭证');
      const bytes=Buffer.from(b.image.split(',')[1],'base64');
      const digest=createHash('sha256').update(bytes).digest('hex');
      await mkdir('materials',{recursive:true});
      const imagePath='materials/'+digest;
      await writeFile(imagePath,bytes);
      const parsed = await runOcr(imagePath);
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [booths]: any = await c.query(
        'SELECT * FROM booths WHERE id=? FOR UPDATE',
        [b.boothId],
      );
      if (!booths.length) throw new BadRequestException('展位不存在');
      const [users]: any = await c.query(
        "SELECT id FROM users WHERE phone=? AND role='buyer'",
        [b.phone],
      );
      if (!users.length) throw new BadRequestException('买家未登记');
      const [counts]: any = await c.query(
        "SELECT COUNT(*) n FROM transactions WHERE booth_id=? AND status != 'cancelled'",
        [b.boothId],
      );
      if (counts[0].n >= booths[0].quota)
        throw new BadRequestException('展位配额已用完');
      const [old]: any = await c.query(
        'SELECT id,status FROM transactions WHERE booth_id=? AND buyer_id=?',
        [b.boothId, users[0].id],
      );
      if (old.length && old[0].status === 'cancelled')
        await c.query(
          "UPDATE transactions SET status='pending',amount=? WHERE id=?",
          [b.amount, old[0].id],
        );
      else
        await c.query(
          'INSERT INTO transactions(booth_id,buyer_id,amount) VALUES (?,?,?)',
          [b.boothId, users[0].id, b.amount],
        );
      const [current]:any=await c.query('SELECT id FROM transactions WHERE booth_id=? AND buyer_id=?',[b.boothId,users[0].id]);
      const [taken]:any=await c.query('SELECT transaction_id FROM evidence WHERE digest=?',[digest]);
      if (taken.length && taken[0].transaction_id !== current[0].id)
        throw new BadRequestException('该交易凭证已用于其他开单');
      const matches = matchTransactionReceipt(
        parsed,
        booths[0].name,
        Number(b.amount),
      );
      const reason=matches?'':'凭证中的企业或成交金额与开单不符';
      if(old.length) {
        await c.query("INSERT INTO failed_evidence(attempt_id,transaction_id,image_path,parsed,reason) SELECT ?,transaction_id,image_path,parsed,reason FROM evidence WHERE transaction_id=? AND reason<>''",[randomUUID(),current[0].id]);
        await c.query('DELETE FROM evidence WHERE transaction_id=?',[current[0].id]);
      }
      await c.query('INSERT INTO evidence(transaction_id,digest,image_path,parsed,reason) VALUES (?,?,?,?,?)',[current[0].id,digest,imagePath,parsed,reason]);
      if(!matches) await c.query("UPDATE transactions SET status='cancelled' WHERE id=?",[current[0].id]);
      await c.commit();
      return { ok: matches, reason };
    } catch (e: any) {
      await c.rollback();
      if (e.code === 'ER_DUP_ENTRY')
        throw new BadRequestException('该买家在此展位已有开单');
      throw e;
    } finally {
      c.release();
    }
  }
  @Post('confirm')
  async confirm(@Body() b: any) {
    const resolved = await resolveDealCodeInput(b.code);
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [rows]: any = await c.query(
        'SELECT * FROM transactions WHERE id=? AND buyer_id=? FOR UPDATE',
        [b.id, b.userId],
      );
      if (!rows.length) throw new BadRequestException('交易不存在');
      if (rows[0].status === 'confirmed') {
        await c.commit();
        return { ok: true };
      }
      if (rows[0].status !== 'pending')
        throw new BadRequestException('交易已处理');
      const [proof]:any=await c.query("SELECT e.reason,b.name company FROM evidence e JOIN transactions t ON e.transaction_id=t.id JOIN booths b ON t.booth_id=b.id WHERE t.id=?",[b.id]);
      if(!proof.length || proof[0].reason || proof[0].company!==resolved.boothName) throw new BadRequestException('专属码或凭证核验未通过');
      await c.query(
        "UPDATE transactions SET status='confirmed',confirmed_at=NOW() WHERE id=?",
        [b.id],
      );
      await c.query(
        "INSERT INTO coupons(user_id,type,source_type,source_id) VALUES (?,'transaction','transaction',?)",
        [b.userId, b.id],
      );
      await c.commit();
      return { ok: true };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  @Post('draw')
  async draw(@Body() b: any) {
    if (typeof b.key !== 'string' || !b.key.trim() || b.key.length > 100) throw new BadRequestException('抽奖请求编号无效');
    const setting = system.settings();
    const date = setting.simulation
      ? setting.date
      : new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    if (date < setting.start || date > setting.end)
      throw new BadRequestException('当前未在展会活动时间内');
    const schedules = setting.drawSchedules || [];
    if (schedules.length) {
      const schedule = schedules.find((item:any) => item.date === date);
      const now = setting.simulation ? (setting.simulationMinute ?? 720) : Number(new Date(Date.now()+8*3600000).toISOString().slice(11,13))*60 + Number(new Date(Date.now()+8*3600000).toISOString().slice(14,16));
      const minutes = (value:string) => Number(value.slice(0,2))*60+Number(value.slice(3,5));
      if (!schedule || now < minutes(schedule.open) || now >= minutes(schedule.close)) throw new BadRequestException('当前不在抽奖开放时段');
    }
    validateDrawLocation(b);
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      await c.query('SELECT id FROM users WHERE id=? FOR UPDATE', [b.userId]);
      const [prior]: any = await c.query(
        'SELECT d.id,d.prize_id,COALESCE(p.name,?) prize FROM draws d LEFT JOIN prizes p ON p.id=d.prize_id WHERE d.coupon_id=? AND d.user_id=?',
        ['未中奖', b.couponId, b.userId],
      );
      if (prior.length) {
        await c.commit();
        return prior[0];
      }
      const [cs]: any = await c.query(
        "SELECT * FROM coupons WHERE id=? AND user_id=? AND status='available' FOR UPDATE",
        [b.couponId, b.userId],
      );
      if (!cs.length) throw new BadRequestException('券不可用');
      if (cs[0].type === 'qualification') {
        const [approved]: any = await c.query(
          "SELECT id FROM applications WHERE user_id=? AND status='approved'",
          [b.userId],
        );
        if (!approved.length)
          throw new BadRequestException('资质审核通过且到馆定位成功后方可抽奖');
      }
      const dailyLimit = setting.dailyLimit ?? 5;
      if (dailyLimit > 0) {
        const [count]:any = await c.query("SELECT COUNT(*) n FROM draws WHERE user_id=? AND DATE(created_at)=CURDATE()", [b.userId]);
        if (count[0].n >= dailyLimit) throw new BadRequestException('今日抽奖次数已用完');
      }
      const [ps]: any = await c.query(
        'SELECT * FROM prizes WHERE pool=? AND remaining>0 AND (prize_date IS NULL OR prize_date=CURDATE()) ORDER BY id FOR UPDATE',
        [cs[0].type],
      );
      let prize: any;
      if (cs[0].type === 'qualification') {
        const [rates]: any = await c.query('SELECT * FROM prize_rates');
        let ticket = randomInt(1000000);
        for (const item of ps) {
          const rate =
            rates.find((r: any) => r.prize_id === item.id)?.basis_points || 0;
          ticket -= rate;
          if (ticket < 0) {
            prize = item;
            break;
          }
        }
      } else {
        await c.query(
          'INSERT IGNORE INTO daily_releases(day,release_minute,release_end) VALUES (?,?,?)',
          [
            date,
            Number(setting.releaseStart ?? 540) +
              randomInt(
                Number(setting.releaseEnd ?? 1020) -
                  Number(setting.releaseStart ?? 540),
              ),
            Number(setting.releaseEnd ?? 1020),
          ],
        );
        const [releases]: any = await c.query(
          'SELECT * FROM daily_releases WHERE day=? FOR UPDATE',
          [date],
        );
        const release = releases[0];
        const minute = setting.simulation
          ? Number(setting.simulationMinute ?? 720)
          : Number(
              new Date(Date.now() + 8 * 3600000).toISOString().slice(11, 13),
            ) *
              60 +
            Number(
              new Date(Date.now() + 8 * 3600000).toISOString().slice(14, 16),
            );
        if (
          !release.prize_id &&
          minute >= release.release_minute &&
          minute < release.release_end &&
          ps.length
        ) {
          prize = ps[0];
          await c.query('UPDATE daily_releases SET prize_id=? WHERE day=?', [
            prize.id,
            date,
          ]);
        }
      }
      if (prize)
        await c.query('UPDATE prizes SET remaining=remaining-1 WHERE id=?', [
          prize.id,
        ]);
      await c.query("UPDATE coupons SET status='used' WHERE id=?", [
        b.couponId,
      ]);
      const [result]: any = await c.query(
        'INSERT INTO draws(request_key,coupon_id,user_id,prize_id,created_at) VALUES (?,?,?,?,NOW())',
        [b.key, b.couponId, b.userId, prize?.id || null],
      );
      await c.commit();
      return {
        id: result.insertId,
        prize_id: prize?.id || null,
        prize: prize?.name || '未中奖',
      };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  @Post('prizes')
  async savePrize(@Body() b: any) {
    const image = b.image == null ? undefined : prizeImage(b.image);
    const name = String(b.name || '').trim();
    if (
      !name ||
      name.length > 150 ||
      !['qualification', 'transaction'].includes(b.pool) ||
      ![b.total, b.weight].every(
        (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000,
      )
    )
      throw new BadRequestException('请填写奖品名称、奖池、非负整数库存和权重');
    const points = Math.round(Number(b.probability || 0) * 10000);
    if (
      !Number.isFinite(points) ||
      points < 0 ||
      points > 1000000 ||
      Math.abs(points - Number(b.probability || 0) * 10000) > 0.00001
    )
      throw new BadRequestException('概率请填写 0 至 100，最多四位小数');
    const c = await db.getConnection();
    try {
      await c.beginTransaction();
      const [lock]: any = await c.query(
        "SELECT * FROM prizes WHERE pool='qualification' FOR UPDATE",
      );
      const [rates]: any = await c.query('SELECT * FROM prize_rates');
      const total = lock
        .filter((p: any) => p.id !== b.id)
        .reduce(
          (sum: number, p: any) =>
            sum +
            (rates.find((r: any) => r.prize_id === p.id)?.basis_points || 0),
          0,
        );
      if (b.pool === 'qualification' && total + points > 1000000)
        throw new BadRequestException('常规奖池概率合计不能超过 100%');
      let id = b.id;
      if (!id) {
        const [result]: any = await c.query(
          'INSERT INTO prizes(pool,name,total,remaining,weight) VALUES (?,?,?,?,?)',
          [b.pool, name, b.total, b.total, 0],
        );
        id = result.insertId;
      } else {
        const [result]: any = await c.query(
          'UPDATE prizes SET name=?,remaining=remaining+(?-total),total=? WHERE id=? AND pool=? AND total-remaining<=?',
          [name, b.total, b.total, id, b.pool, b.total],
        );
        if (!result.affectedRows)
          throw new BadRequestException('库存不能低于已发放数量');
      }
      await c.query('DELETE FROM prize_rates WHERE prize_id=?', [id]);
      await c.query(
        'INSERT INTO prize_rates(prize_id,basis_points) VALUES (?,?)',
        [id, points],
      );
      await c.query('UPDATE prizes SET prize_date=? WHERE id=?', [
        b.prize_date || null,
        id,
      ]);
      await c.commit();
      if (image !== undefined) system.run('INSERT OR REPLACE INTO prize_images VALUES (?,?)', [id, image]);
      system.run('INSERT OR REPLACE INTO prize_details VALUES (?,?)', [
        id,
        String(b.description || ''),
      ]);
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
    return { ok: true };
  }
  @Post('redeem')
  async redeem(@Body() b: any) {
    try {
      const [result]: any = await db.query(
        'INSERT INTO redemptions(draw_id,operator_id) SELECT id,? FROM draws WHERE id=? AND prize_id IS NOT NULL',
        [b.operatorId || 1, b.id],
      );
      if (!result.affectedRows) throw new BadRequestException('中奖记录不存在');
      return { ok: true };
    } catch (e: any) {
      if (e.code === 'ER_DUP_ENTRY')
        throw new BadRequestException('该奖品已核销');
      throw e;
    }
  }
}
