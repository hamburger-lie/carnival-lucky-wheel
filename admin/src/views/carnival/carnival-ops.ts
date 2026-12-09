import { ElMessage } from "element-plus";
import type { Router } from "vue-router";

export type PaletteItem = {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
  keywords?: string;
};

export const NAV_ITEMS: { name: string; title: string; aliases: string[] }[] = [
  { name: "Welcome", title: "数据看板", aliases: ["看板", "dashboard", "首页"] },
  { name: "报名名单", title: "报名名单", aliases: ["名单", "报名"] },
  { name: "资质审核", title: "资质审核", aliases: ["审核", "待审核"] },
  { name: "邀请记录", title: "邀请记录", aliases: ["邀请", "裂变名单"] },
  { name: "裂变管理", title: "裂变管理", aliases: ["裂变", "排行榜"] },
  { name: "奖池库存", title: "奖池库存", aliases: ["奖品", "奖池"] },
  { name: "展商管理", title: "展位与额度", aliases: ["展商", "展位", "额度"] },
  { name: "成交核验", title: "成交核验", aliases: ["成交", "核验", "OCR"] },
  { name: "抽奖控制", title: "抽奖控制", aliases: ["抽奖", "时段"] },
  { name: "数据导出", title: "数据导出", aliases: ["导出", "csv"] },
  { name: "账号管理", title: "账号管理", aliases: ["账号", "权限", "员工"] },
];

export function goCarnivalPage(router: Router, title: string, query?: Record<string, string>) {
  const item = NAV_ITEMS.find(i => i.title === title || i.name === title);
  const name = item?.name || title;
  router.push({ name: name === "数据看板" ? "Welcome" : name, query });
}

export async function copyText(text: string, label = "已复制") {
  const value = String(text || "").trim();
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    ElMessage.success({ message: label, duration: 1200, grouping: true });
  } catch {
    ElMessage.warning("复制失败，请手动选择文本");
  }
}

export function loadPrefs<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem("carnival:prefs:" + key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export function savePrefs(key: string, value: unknown) {
  try {
    sessionStorage.setItem("carnival:prefs:" + key, JSON.stringify(value));
  } catch {
    /* ignore quota */
  }
}

export function isTypingTarget(target: EventTarget | null) {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return !!target.closest(".el-input, .el-textarea, .el-select, .el-dialog, .el-drawer");
}

export function buildSearchIndex(state: any, router: Router): PaletteItem[] {
  if (!state) return [];
  const items: PaletteItem[] = [];
  for (const a of state.applications || []) {
    const hay = [a.name, a.phone, a.company, a.credential_number].join(" ");
    items.push({
      id: "app-" + a.id,
      label: `${a.name} · ${a.phone}`,
      hint: `报名 · ${a.status}`,
      group: "报名检索",
      keywords: hay,
      run: () => {
        if (a.status === "pending") {
          goCarnivalPage(router, "资质审核", { application: String(a.id) });
          return;
        }
        goCarnivalPage(router, "报名名单", { q: a.phone || a.name });
      },
    });
  }
  for (const b of state.booths || []) {
    items.push({
      id: "booth-" + b.id,
      label: b.name,
      hint: `展商 · 剩余 ${Math.max(0, b.quota - b.used)}/${b.quota}`,
      group: "展商",
      keywords: [b.name, b.contact_phone, b.booth_number, b.code].join(" "),
      run: () => goCarnivalPage(router, "展位与额度"),
    });
  }
  for (const t of state.transactions || []) {
    items.push({
      id: "tx-" + t.id,
      label: `${t.booth} · ${t.amount}元`,
      hint: `成交 #${t.id} · ${t.phone}`,
      group: "成交",
      keywords: [t.booth, t.phone, t.name, String(t.id)].join(" "),
      run: () => goCarnivalPage(router, "成交核验", { q: t.booth || t.phone }),
    });
  }
  return items;
}