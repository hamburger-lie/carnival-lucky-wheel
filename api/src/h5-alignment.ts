import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomInt } from 'node:crypto';
import { db } from './app.controller.js';
import { system } from './system.js';
import { BadRequestException } from '@nestjs/common';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCode6() {
  let out = '';
  do {
    out = '';
    for (let index = 0; index < 6; index++) out += CODE_CHARS[randomInt(CODE_CHARS.length)];
  } while (!/[A-Z]/.test(out) || !/[0-9]/.test(out));
  return out;
}

type BoothConnection = Awaited<ReturnType<typeof db.getConnection>>;

export async function ensureCompanyCode(company: string) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const code = await companyCodeInTransaction(company, connection);
    await connection.commit();
    return code;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function companyCodeInTransaction(company: string, connection: BoothConnection) {
  const [existing]: any = await connection.query('SELECT code FROM company_codes WHERE company=? FOR UPDATE', [company]);
  if (/^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}$/.test(existing[0]?.code || ''))
    return existing[0].code as string;
  if (existing.length)
    await connection.query('INSERT IGNORE INTO company_code_aliases(code,company) VALUES (?,?)', [existing[0].code, company]);

  for (let attempt = 0; attempt < 40; attempt++) {
    const code = await unusedCode6(connection);
    if (existing.length) {
      const [updated]: any = await connection.query('UPDATE IGNORE company_codes SET code=? WHERE company=?', [code, company]);
      if (updated.affectedRows) return code;
    } else {
      const [inserted]: any = await connection.query('INSERT IGNORE INTO company_codes(company,code) VALUES (?,?)', [company, code]);
      if (inserted.affectedRows) return code;
      const [current]: any = await connection.query('SELECT code FROM company_codes WHERE company=? FOR UPDATE', [company]);
      if (current.length) return current[0].code as string;
    }
  }
  throw new BadRequestException('码池繁忙，请稍后重试');
}

async function unusedCode6(connection: Pick<BoothConnection, 'query'> | typeof db) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const code = generateCode6();
    const [rows]: any = await connection.query(
      'SELECT code FROM company_codes WHERE code=? UNION ALL SELECT invite_code FROM booth_public_codes WHERE invite_code=? OR deal_code=? UNION ALL SELECT code FROM company_code_aliases WHERE code=?',
      [code, code, code, code],
    );
    if (!rows.length) return code;
  }
  throw new BadRequestException('码池繁忙，请稍后重试');
}

export async function resolveDealCodeInput(input: string) {
  const raw = String(input || '').trim();
  if (!raw) throw new BadRequestException('请填写展商专属码');

  const six = raw.toUpperCase();
  const [companies]: any = await db.query('SELECT company FROM company_codes WHERE code=? UNION ALL SELECT company FROM company_code_aliases WHERE LOWER(code)=LOWER(?)', [six, raw]);
  if (companies.length) {
    const [booths]: any = await db.query('SELECT b.id,b.name,c.code FROM booths b JOIN company_codes c ON c.company=b.name WHERE b.name=? ORDER BY b.id', [companies[0].company]);
    if (!booths.length) throw new BadRequestException('展位信息不存在');
    return { boothId: booths[0].id, boothName: booths[0].name, dealCode: booths[0].code as string };
  }
  if (/^[A-Z0-9]{6}$/.test(six)) {
    const [rows]: any = await db.query(
      'SELECT b.id,b.name,k.code deal_code FROM booths b JOIN booth_public_codes c ON c.booth_id=b.id JOIN company_codes k ON k.company=b.name WHERE c.deal_code=?',
      [six],
    );
    if (!rows.length) throw new BadRequestException('成交展商码无效');
    return {
      boothId: rows[0].id,
      boothName: rows[0].name,
      dealCode: rows[0].deal_code as string,
    };
  }

  throw new BadRequestException('请输入 6 位字母和数字组成的展商专属码');
}

export async function ensureBoothPublicCodes(boothId: number, connection: Pick<BoothConnection, 'query'> | typeof db = db) {
  const [existing]: any = await connection.query(
    'SELECT invite_code, deal_code FROM booth_public_codes WHERE booth_id=?',
    [boothId],
  );
  if (existing.length) return existing[0];
  const invite = await unusedCode6(connection);
  let deal = await unusedCode6(connection);
  while (deal === invite) deal = await unusedCode6(connection);
  await connection.query(
    'INSERT INTO booth_public_codes(booth_id,invite_code,deal_code) VALUES (?,?,?)',
    [boothId, invite, deal],
  );
  return { invite_code: invite, deal_code: deal };
}

export async function runOcr(imagePath: string) {
  const engine = process.env.OCR_ENGINE || 'local';
  const script = engine === 'volc' ? 'ocr-volc.py' : 'ocr.py';
  try {
    const { stdout } = await promisify(execFile)(
      process.env.OCR_PYTHON || 'python',
      [script, imagePath],
      { timeout: 60000, encoding: 'utf8', windowsHide: true },
    );
    return stdout.trim();
  } catch {
    throw new BadRequestException(
      process.env.OCR_ENGINE === 'volc'
        ? '火山引擎识别暂不可用，请稍后重试'
        : '凭证识别服务暂不可用，请重试',
    );
  }
}

export function pavilionFence() {
  const gate = system.query(
    'SELECT latitude,longitude,radius FROM venue_gate WHERE id=1',
  )[0];
  const settings = system.settings() as any;
  return {
    latitude: Number(gate?.latitude ?? settings.venueLatitude ?? 23.103),
    longitude: Number(gate?.longitude ?? settings.venueLongitude ?? 113.361),
    radius: Number(gate?.radius ?? settings.venueRadius ?? 1200),
    minAccuracy: Number(settings.venueMinAccuracy ?? 80),
  };
}

/** 比对凭证 OCR 文本与展商名、金额（忽略空白与常见分隔符差异） */
export function normalizeReceiptText(text: string) {
  return text
    .replace(/\s/g, '')
    .replace(/[·•‧．.\u00B7\u30FB\-—_]/g, '');
}

export function matchTransactionReceipt(
  parsed: string,
  boothName: string,
  amount: number,
) {
  const amounts = [
    ...parsed.matchAll(
      /(?:实付|合计|交易金额|支付金额|total|amount)[：:\s￥¥]*([0-9,]+(?:\.\d{1,2})?)/gi,
    ),
  ];
  const amountOk = amounts.some(
    (m) => Number(m[1].replaceAll(',', '')) === Number(amount),
  );
  const norm = normalizeReceiptText(parsed);
  const name = normalizeReceiptText(boothName);
  const nameOk = name.length >= 2 && norm.includes(name);
  return amountOk && nameOk;
}

export function validateDrawLocation(body: any) {
  if (!Number.isFinite(body.latitude) || !Number.isFinite(body.longitude))
    throw new BadRequestException('请开启定位后再抽奖');
  if (!Number.isFinite(body.accuracy) || body.accuracy <= 0)
    throw new BadRequestException('定位精度无效，请重新获取位置');
  const fence = pavilionFence();
  if (body.accuracy > fence.minAccuracy)
    throw new BadRequestException('定位精度不足，请到展馆内开阔处重试');
  const radians = Math.PI / 180;
  const a =
    Math.sin(((body.latitude - fence.latitude) * radians) / 2) ** 2 +
    Math.cos(fence.latitude * radians) *
      Math.cos(body.latitude * radians) *
      Math.sin(((body.longitude - fence.longitude) * radians) / 2) ** 2;
  const distance = 12742000 * Math.asin(Math.sqrt(Math.min(1, a)));
  if (distance > fence.radius)
    throw new BadRequestException('当前不在展馆抽奖范围内，请到广州琶洲广交会展馆附近再试');
}

export function verifyLabelFromTransaction(row: any, evidence: any) {
  if (evidence?.reason) return { status: '不通过', reason: evidence.reason };
  if (row.status === 'confirmed') return { status: '通过', reason: '' };
  if (row.status === 'cancelled') return { status: '不通过', reason: evidence?.reason || '核验未通过' };
  return { status: '待核验', reason: '' };
}
