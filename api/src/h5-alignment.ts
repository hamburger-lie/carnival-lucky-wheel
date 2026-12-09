import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomInt } from 'node:crypto';
import { db } from './app.controller.js';
import { system } from './system.js';
import { BadRequestException } from '@nestjs/common';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCode6() {
  let out = '';
  for (let i = 0; i < 6; i++) out += CODE_CHARS[randomInt(CODE_CHARS.length)];
  return out;
}

export async function uniqueCode6(column: 'invite_code' | 'deal_code') {
  for (let attempt = 0; attempt < 40; attempt++) {
    const code = generateCode6();
    const [rows]: any = await db.query(
      `SELECT booth_id FROM booth_public_codes WHERE ${column}=?`,
      [code],
    );
    if (!rows.length) return code;
  }
  throw new BadRequestException('码池繁忙，请稍后重试');
}

/** 6 位成交码，或 company_codes 旧版长码（后台「旧版长码」列） */
export async function resolveDealCodeInput(input: string) {
  const raw = String(input || '').trim();
  if (!raw) throw new BadRequestException('请填写展商专属码');

  const six = raw.toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(six)) {
    const [rows]: any = await db.query(
      'SELECT b.id,b.name,c.deal_code FROM booths b JOIN booth_public_codes c ON c.booth_id=b.id WHERE c.deal_code=?',
      [six],
    );
    if (!rows.length) throw new BadRequestException('成交展商码无效');
    return {
      boothId: rows[0].id,
      boothName: rows[0].name,
      dealCode: rows[0].deal_code as string,
    };
  }

  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)
  ) {
    const [cc]: any = await db.query(
      'SELECT company FROM company_codes WHERE LOWER(code)=LOWER(?)',
      [raw],
    );
    if (!cc.length) throw new BadRequestException('展商专属码无效');
    const [booths]: any = await db.query(
      'SELECT id,name FROM booths WHERE name=?',
      [cc[0].company],
    );
    if (!booths.length) throw new BadRequestException('展位信息不存在');
    const codes = await ensureBoothPublicCodes(booths[0].id);
    return {
      boothId: booths[0].id,
      boothName: booths[0].name,
      dealCode: codes.deal_code as string,
    };
  }

  throw new BadRequestException('请输入 6 位成交码或后台展示的展商专属码');
}

export async function ensureBoothPublicCodes(boothId: number) {
  const [existing]: any = await db.query(
    'SELECT invite_code, deal_code FROM booth_public_codes WHERE booth_id=?',
    [boothId],
  );
  if (existing.length) return existing[0];
  const invite = await uniqueCode6('invite_code');
  const deal = await uniqueCode6('deal_code');
  await db.query(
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