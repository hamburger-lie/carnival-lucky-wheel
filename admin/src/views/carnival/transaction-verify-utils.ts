export type VerifyLabel = "通过" | "不通过" | "待核验";

export const TRANSACTION_CSV_EXTRA_HEADERS = [
  "录入信息",
  "AI解析结果",
  "核验状态",
  "不通过原因",
];

export function listEvidence(evidence: any[], transactionId: number) {
  return (evidence || []).filter((e: any) => e.transaction_id === transactionId);
}

export function currentEvidence(evidence: any[], transactionId: number) {
  return listEvidence(evidence, transactionId).find(
    (item: any) => Number(item.current) === 1,
  );
}

export function verificationStatus(row: any, evidence: any[]): VerifyLabel {
  const current = currentEvidence(evidence, row.id);
  if (current) return current.reason ? "不通过" : "通过";
  return row.status === "confirmed" ? "通过" : "待核验";
}

export function verifyTagType(label: VerifyLabel) {
  const map = { 通过: "success", 不通过: "danger", 待核验: "warning" } as const;
  return map[label];
}

export function grantLabel(status: string) {
  if (status === "confirmed") return "已发放成交券";
  if (status === "cancelled") return "已作废";
  if (status === "pending") return "待买家确认";
  return "未发放";
}

export function grantTagType(status: string) {
  if (status === "confirmed") return "success";
  if (status === "cancelled") return "info";
  return "warning";
}

export function transactionExportExtras(row: any, evidence: any[]) {
  const all = listEvidence(evidence, row.id);
  return [
    `展商 ${row.booth}；金额 ${row.amount}`,
    all.map((e: any) => e.parsed || "").join(" | ") || "无识别文字",
    verificationStatus(row, evidence),
    all
      .map((e: any) => e.reason)
      .filter(Boolean)
      .join(" | "),
  ];
}

export function maskPhone(value: string) {
  return String(value || "").replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
}

export function normalizeReceiptText(text: string) {
  return String(text || "")
    .replace(/\s/g, "")
    .replace(/[·•‧．.\u00b7\u30fb\-—_]/g, "");
}

export function ocrAmounts(parsed: string): number[] {
  const matches = [
    ...String(parsed || "").matchAll(
      /(?:实付|合计|交易金额|支付金额|total|amount)[：:\s￥¥]*([0-9,]+(?:\.\d{1,2})?)/gi,
    ),
  ];
  return matches.map(m => Number(String(m[1]).replaceAll(",", ""))).filter(n => Number.isFinite(n));
}

export function ocrMatchSummary(parsed: string, boothName: string, amount: number) {
  const amounts = ocrAmounts(parsed);
  const amountOk = amounts.some(a => a === Number(amount));
  const name = normalizeReceiptText(boothName);
  const norm = normalizeReceiptText(parsed);
  const nameOk = name.length >= 2 && norm.includes(name);
  return { amountOk, nameOk, amounts };
}

export function ocrDisplayText(parsed: string, maxLines = 6) {
  const lines = String(parsed || "")
    .trim()
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (!lines.length) return "（未识别到文字）";
  if (lines.length <= maxLines) return lines.join("\n");
  return lines.slice(0, maxLines).join("\n") + "\n…";
}