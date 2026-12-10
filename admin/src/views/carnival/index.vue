<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";
import { getToken } from "@/utils/auth";
import { carnivalApiBase } from "@/utils/carnival-api";
import { useUserStoreHook } from "@/store/modules/user";
import VenueGate from "./VenueGate.vue";
import Dashboard from "./Dashboard.vue";
import Exhibitors from "./Exhibitors.vue";
import DrawControl from "./DrawControl.vue";
import FissionManage from "./FissionManage.vue";
import DataExport from "./DataExport.vue";
import StaffManage from "./StaffManage.vue";
import PrizeStock from "./PrizeStock.vue";
import TransactionVerify from "./TransactionVerify.vue";
import ApplicantList from "./ApplicantList.vue";
import CarnivalCommandPalette from "./CarnivalCommandPalette.vue";
import CopyText from "./CopyText.vue";
import {
  TRANSACTION_CSV_EXTRA_HEADERS,
  transactionExportExtras,
} from "./transaction-verify-utils";
import {
  buildSearchIndex,
  copyText,
  goCarnivalPage,
  isTypingTarget,
  loadPrefs,
  NAV_ITEMS,
  savePrefs,
  type PaletteItem,
} from "./carnival-ops";
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from "vue";
import "./carnival-motion.scss";

provide("carnivalCopy", copyText);
const route = useRoute();
const router = useRouter();
const page = computed({
  get: () => String(route.meta.title || "概览"),
  set: (title: string) => { router.push({name: title === "概览" ? "Welcome" : title}); }
});
/** 与 PRD「操作员仅审核·查询·导出」一致：以下页面仅管理员 */
const ADMIN_ONLY_PAGES = [
  "抽奖控制",
  "奖池库存",
  "展位与额度",
  "展商管理",
  "账号管理",
  "数据看板",
  "裂变管理",
  "裂变排行榜",
  "邀请记录",
  "成交核验",
];
const canViewCurrentPage = computed(() => {
  if (!state.value) return false;
  if (state.value.staffRole === "admin") return true;
  return !ADMIN_ONLY_PAGES.includes(page.value);
});
const api = carnivalApiBase();
const token = computed(() => getToken()?.accessToken || "");
const notice = ref("");
const state = ref<any>(null);
const paletteOpen = ref(false);
const pendingCount = computed(
  () => (state.value?.applications || []).filter((a: any) => a.status === "pending").length,
);
const paletteItems = computed<PaletteItem[]>(() => {
  const items: PaletteItem[] = [];
  for (const nav of NAV_ITEMS) {
    items.push({
      id: "nav-" + nav.name,
      label: nav.title,
      group: "跳转页面",
      keywords: [nav.title, ...nav.aliases].join(" "),
      run: () => goCarnivalPage(router, nav.title),
    });
  }
  items.push({
    id: "act-refresh",
    label: "刷新数据",
    hint: "快捷键 R",
    group: "快捷操作",
    keywords: "refresh reload 刷新",
    run: () => refresh(),
  });
  if (pendingCount.value) {
    items.push({
      id: "act-review",
      label: `开始审核待审（${pendingCount.value}）`,
      group: "快捷操作",
      keywords: "pending 待审核 审核",
      run: () => jumpPendingReview(),
    });
  }
  return [...items, ...buildSearchIndex(state.value, router)];
});
function jumpPendingReview() {
  const next = state.value?.applications?.find((a: any) => a.status === "pending");
  router.push({ name: "资质审核" }).then(() => {
    if (next) openReview(next);
  });
}
function onGlobalKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    paletteOpen.value = true;
    return;
  }
  if (event.key === "/" && !isTypingTarget(event.target)) {
    event.preventDefault();
    paletteOpen.value = true;
    return;
  }
  if ((event.key === "r" || event.key === "R") && !event.ctrlKey && !event.metaKey && !isTypingTarget(event.target)) {
    event.preventDefault();
    refresh();
  }
}
const invitePrefs = loadPrefs("邀请记录", { inviteSearch: "", inviteStage: "" });
const inviteSearch = ref(invitePrefs.inviteSearch);
const invitePage = ref(1);
const reviewPage = ref(1);
const inviteStage = ref(invitePrefs.inviteStage);
watch([inviteSearch, inviteStage], () => {
  savePrefs("邀请记录", {
    inviteSearch: inviteSearch.value,
    inviteStage: inviteStage.value,
  });
});
const invitationRows = computed(() => {
  if (!state.value) return [];
  const buyers = new Map<number,any>(state.value.applications.map((a:any) => [a.user_id,a]));
  const arrived = new Set(state.value.coupons.filter((c: any) => c.source_type === "checkin").map((c: any) => c.user_id));
  const purchased = new Set(state.value.transactions.filter((t: any) => t.status === "confirmed").map((t: any) => t.buyer_id));
  return state.value.invitations.map((i: any) => ({
    ...i, applicant: buyers.get(i.invitee_id), sender: buyers.get(i.inviter_id), arrived: arrived.has(i.invitee_id), purchased: purchased.has(i.invitee_id),
  }));
});
const invitationIndex = computed(() => {
  const result = new Map<number, {total:number; names:string[]}>();
  for (const invite of state.value?.invitations || []) {
    const entry = result.get(invite.inviter_id) || {total:0,names:[]};
    if (invite.status === "approved") entry.total++;
    const statusName = invite.status === "approved" ? "" : invite.status === "pending" ? "（待审核）" : invite.status === "rejected" ? "（已驳回）" : invite.status === "supplement" ? "（待补件）" : "";
    entry.names.push(invite.invitee + statusName);
    result.set(invite.inviter_id, entry);
  }
  return result;
});
const exportTypes = [
  ["报名名单","applications","name:姓名,company:企业或门店,phone:手机号,created_at:首次提交,latest_submission:最近提交,status:审核状态,reviewer:审核人,reviewed_at:审核时间"],
  ["审核结果","applications","name:姓名,company:企业或门店,phone:手机号,status:审核状态,review_note:审核意见,reviewer:审核人,reviewed_at:审核时间"],
  ["抽奖记录","draws","id:记录号,name:姓名,created_at:抽奖时间,prize:奖品,pool:奖池"],
  ["中奖记录","draws","id:记录号,name:姓名,created_at:中奖时间,prize:奖品,pool:奖池"],
  ["成交记录","transactions","booth:展商,phone:买家手机号,amount:交易金额,created_at:时间,grant:发放结果"],
  ["展商额度使用情况","booths","name:企业名称,booth_number:展位号,area:展位面积,contact_phone:联系人手机号,inviteCode:邀约码6位,dealCode:成交码6位,code:旧版长码,quota:可发放次数,used:已发放次数,remaining:剩余额度"]
];
function latestReview(id: number) {
  return (state.value?.history || []).find((item: any) => item.application_id === id);
}
function drawPool(row: any) {
  const coupon = (state.value?.coupons || []).find((item: any) => item.id === row.coupon_id);
  return coupon?.type === "transaction" ? "展商成交池" : coupon?.type === "qualification" ? "专业买家池" : "";
}
function exportValue(row: any, key: string, table: string) {
  if (key === "reviewer") return latestReview(row.id)?.reviewer || "";
  if (key === "reviewed_at") return latestReview(row.id)?.created || "";
  if (key === "pool") return drawPool(row);
  if (key === "remaining") return Math.max(0, Number(row.quota || 0) - Number(row.used || 0));
  if (key === "grant") return row.status === "confirmed" ? "已发放" : "未发放";
  if (key === "status" && table === "applications") return reviewTabs[row.status] || label(row.status);
  if (key === "status") return label(row[key]);
  return row[key];
}
function exportTable([title,table,fields]:string[]) {
  const columns = fields.split(",").map(field=>field.split(":"));
  const rows = state.value[table].filter((r:any)=> {
    if (title==="中奖记录" && !r.prize_id) return false;
    if ((table==="applications") && exportStatus.value && r.status!==exportStatus.value) return false;
    if (table==="draws" && exportDates.value?.length && (String(r.created_at).slice(0,10)<exportDates.value[0] || String(r.created_at).slice(0,10)>exportDates.value[1])) return false;
    if (table==="transactions") return true;
    if (table==="applications") return matchesApplicant(r,reviewSearch.value) && submittedInRange(r);
    return true;
  });
  const headers=columns.map(c=>c[1]);
  if(table==="transactions") headers.push(...TRANSACTION_CSV_EXTRA_HEADERS);
  downloadCsv(title+".csv",[headers,...rows.map((r:any)=>{
    const cells=columns.map(([key])=>exportValue(r,key,table));
    if(table==="transactions") {
      cells.push(...transactionExportExtras(r, state.value.evidence || []));
    }
    return cells;
  })]);
}
const visibleInvites = computed(() => invitationRows.value.filter((i: any) =>
  [i.inviter, i.invitee, i.applicant?.phone, i.sender?.phone].some(value => String(value || "").includes(inviteSearch.value.trim())) &&
  (!inviteStage.value || (inviteStage.value === "pending" && i.status === "pending") || (inviteStage.value === "arrived" && i.arrived) || (inviteStage.value === "purchased" && i.purchased))
));
function logout() { useUserStoreHook().logOut(); }
function authorization() { return {Authorization: "Bearer " + token.value}; }
async function refresh() {
  if (!token.value) return;
  const activeToken = token.value;
  try {
    const response = await fetch(api + "/state", {headers: authorization()});
    if (activeToken !== token.value) return;
    if ([401,403].includes(response.status)) { logout(); throw Error("请重新登录"); }
    if (!response.ok) throw Error("读取后台数据失败");
    const data = await response.json();
    if (activeToken !== token.value) return;
    if (!data.staffRole) { logout(); throw Error("请使用管理员账号登录"); }
    state.value = data;
    if (route.query.application && !reviewing.value) {
      const application = data.applications.find((a:any) => String(a.id) === route.query.application && a.status === "pending");
      if (application) {
        reviewing.value = application;
        checks.value = ["未核验","未核验","未核验"];
        decision.value = "";
        reviewNote.value = "";
        reviewFromInvites.value = route.query.from === "invite";
      }
    }
    config.value = {...config.value, ...data.settings, inviteLimit: data.settings.inviteLimit ?? 3, dailyLimit: data.settings.dailyLimit ?? 5};
  } catch (e: any) { notice.value = e.message; }
}
async function action(endpoint: string, body: any, message: string) {
  try {
    const response = await fetch(api + "/" + endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authorization() },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(
        Array.isArray(data.message) ? data.message.join("，") : data.message,
      );
    notice.value =
      data.sample || (data.prize ? "抽奖结果：" + data.prize : message);
    await refresh();
  } catch (e: any) { notice.value = e.message; }
}
const preview = ref("");
const reviewSteps = ["材料完整清晰", "凭证真实性", "去重与名单核对"];
const reviewQuickNotes = [
  "证件不合格，请更换清晰有效的资质凭证",
  "材料不完整，请补全营业执照或工作证明",
  "凭证不清晰，请重新拍摄后上传",
  "企业与凭证信息不一致，请核对后重新提交",
  "凭证真实性无法确认，请提供原件照片",
  "重复报名或凭证已被使用",
];
const checks = ref<string[]>([]);
const checksPassed = computed(() => reviewSteps.every((_, index) => checks.value[index] === "通过"));
function applyQuickNote(text: string) {
  reviewNote.value = text;
}
const deskSearch = ref("");
function maskPhone(value: string) {
  return String(value || "").replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
}
function matchesApplicant(a: any, query: string) {
  const term = query.trim();
  if (/^CARNIVAL-/i.test(term)) return term.toUpperCase() === "CARNIVAL-" + a.user_id;
  return [a.name, a.company, a.phone, a.credential_number].some(value => String(value || "").includes(term));
}
const reviewDates = ref<string[]>([]);
const reviewPrefsKey = "资质审核";
const reviewPrefs = loadPrefs(reviewPrefsKey, {
  reviewSearch: "",
  reviewFilter: "pending",
  reviewDates: [] as string[],
});
const reviewSearch = ref(reviewPrefs.reviewSearch);
const reviewFilter = ref(reviewPrefs.reviewFilter);
if (reviewPrefs.reviewDates?.length) reviewDates.value = reviewPrefs.reviewDates;
watch([reviewSearch, reviewFilter, reviewDates], () => {
  savePrefs(reviewPrefsKey, {
    reviewSearch: reviewSearch.value,
    reviewFilter: reviewFilter.value,
    reviewDates: reviewDates.value,
  });
});
const exportStatus = ref("");
const exportDates = ref<string[]>([]);
function submittedInRange(row: any) {
  if (!reviewDates.value?.length) return true;
  return [row.created_at, row.latest_submission].some(value => {
    const day = String(value || "").slice(0, 10);
    return day >= reviewDates.value[0] && day <= reviewDates.value[1];
  });
}
const reviewing = ref<any>(null);
const decision = ref("");
watch(decision, (value) => {
  if (value === "approved") checks.value = reviewSteps.map(() => "通过");
  else if (value === "supplement" || value === "rejected") checks.value = reviewSteps.map(() => "不通过");
});
const reviewError = ref("");
const materialImages = ref<{id:number; image:string; error:string}[]>([]);
const materialLoading = ref(false);
const reviewTabs: Record<string, string> = {pending:"待审核", supplement:"待补件", approved:"已通过", rejected:"已驳回"};
const nextAfterReview = ref(true);
watch(reviewing, async (application) => {
  materialImages.value = [];
  reviewError.value = "";
  if (!application) { materialLoading.value = false; return; }
  materialLoading.value = true;
  const files = (state.value?.files || []).filter((f:any) => f.application_id === application.id);
  const images = await Promise.all(files.map(async (f:any) => {
    try {
      const response = await fetch(api + "/material/" + f.id, {headers:authorization()});
      if (!response.ok) throw Error("材料读取失败");
      return {id:f.id, image:(await response.json()).image, error:""};
    } catch { return {id:f.id, image:"", error:"材料读取失败，请关闭后重试"}; }
  }));
  if (reviewing.value?.id === application.id) {
    materialImages.value = images;
    materialLoading.value = false;
  }
});
const reviewOpen = computed({get:() => !!reviewing.value && page.value === "资质审核", set:(value:boolean) => {if (!value && !submittingReview.value) closeReview();}});

const reviewNote = ref("");
const submittingReview = ref(false);
const applicationsInQueue = computed(() =>
  (state.value?.applications || []).filter((a: any) => a.status === reviewFilter.value && matchesApplicant(a, reviewSearch.value) && submittedInRange(a))
);
const reviewFromInvites = ref(false);
function closeReview() {
  reviewing.value = null;
  if (reviewFromInvites.value) page.value = "邀请记录";
  reviewFromInvites.value = false;
}
function openReview(application: any, fromInvites = false) {
  reviewFromInvites.value = fromInvites;

  if (fromInvites) {
    router.push({name:"资质审核",query:{application:String(application.id),from:"invite"}});
  } else if (page.value !== "资质审核") page.value = "资质审核";
  reviewing.value = application;
  checks.value = ["未核验", "未核验", "未核验"];
  decision.value = "";
  reviewNote.value = "";
  notice.value = "";
}
async function submitReview() {
  if (submittingReview.value || !reviewing.value || !decision.value) return;
  if (decision.value === "approved" && !checksPassed.value) return;
  if (decision.value !== "approved" && !reviewNote.value.trim()) return;
  submittingReview.value = true;
  reviewError.value = "";
  const application = reviewing.value;
  try {
    const response = await fetch(api + "/review", {
      method:"POST", headers:{"Content-Type":"application/json", ...authorization()},
      body:JSON.stringify({id:application.id, submissions:application.submissions, status:decision.value,
        checks:Object.fromEntries(reviewSteps.map((step,i) => [step,checks.value[i]])), note:reviewNote.value.trim()})
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.message || "审核保存失败");
    // Update the visible queue even when a subsequent refresh encounters a network error.
    const saved = state.value.applications.find((a:any) => a.id === application.id);
    if (saved) { saved.status = decision.value; saved.review_note = reviewNote.value.trim(); }
    await refresh();
    const next = applicationsInQueue.value.find((a:any) => a.status === "pending" && a.id !== application.id);
    if (nextAfterReview.value && !reviewFromInvites.value && next) openReview(next);
    else closeReview();
    notice.value = application.name + " · 审核结果已保存";
  } catch (error:any) { reviewError.value = error.message; }
  finally { submittingReview.value = false; }
}
async function viewMaterial(id: number) {
  const r = await fetch(api + "/material/" + id, { headers: authorization() });
  if (r.ok) preview.value = (await r.json()).image;
}
function label(s: string) {
  return (
    (
      {
        pending: "待处理",
        approved: "已通过",
        supplement: "待补件",
        rejected: "已驳回",
        confirmed: "已确认",
        available: "可使用",
        used: "已使用",
        qualification: "资格券",
        transaction: "成交券",
      } as any
    )[s] || s
  );
}
const excluded = ref({ phone: "", reason: "" });
const paperForm = ref({
  number: "",
  kind: "qualification",
  userId: 3,
  boothId: 1,
  phone: "13800000002",
  amount: 500,
  signed: false,
});
const filters = ref({ text: "", status: "" });
const reportPage = ref(1);
const visibleTransactions = computed(() =>
  state.value.transactions.filter(
    (t: any) =>
      (!filters.value.text ||
        [t.name, t.phone, t.booth, String(t.id)]
          .join(" ")
          .includes(filters.value.text)) &&
      (!filters.value.status || t.status === filters.value.status),
  ),
);
const followNote = ref<Record<number, string>>({});
function formatMinute(n: number) {
  return (
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
function parseMinute(s: string) {
  const [h, m] = s.split(":").map(Number);
  return Number(h) * 60 + Number(m);
}
const config = ref({
  drawSchedules: [] as {date:string;open:string;close:string}[], areaRate:4/9, dailyLimit:5, inviteLimit:3,
  appearance: { title: "", banner: "", color: "", drawLabel: "" },
  start: "2027-03-10",
  end: "2027-03-12",
  date: "2027-03-10",
  simulation: true,
  releaseStart: 540,
  releaseEnd: 1020,
  simulationMinute: 720,
});
const deskApplicants = computed(() => (state.value?.applications || []).filter((a:any) => a.status === "approved" && matchesApplicant(a, deskSearch.value)));
const ledgerSearch = ref("");
const ledgerPool = ref("");
const ledgerStatus = ref("");
const sourceNames: Record<string,string> = {invite:"同行邀请", checkin:"现场签到", transaction:"成交确认"};
const records = computed(() => {
  const owners = new Map<number,string>((state.value?.applications || []).map((a:any) => [a.user_id, a.name]));
  const draws = new Map<number,any>((state.value?.draws || []).map((d:any) => [d.coupon_id, d]));
  return (state.value?.coupons || []).map((c:any) => ({
    ...c, owner: owners.get(c.user_id) || "买家 #" + c.user_id,
    source: sourceNames[c.source_type] || c.source_type, draw: draws.get(c.id)
  }));
});
const filteredLedger = computed(() => records.value.filter((c:any) =>
  (!ledgerPool.value || c.type === ledgerPool.value) && (!ledgerStatus.value || c.status === ledgerStatus.value) &&
  [c.owner, c.id, c.source + " #" + c.source_id].some(v => String(v).includes(ledgerSearch.value.trim()))
));
const ledgerLimit = ref(50);
const winnerQuery = ref("");
const winnerStage = ref("");
const publicPreview = ref(false);
const winners = computed(() => {
  const receipts = new Map<number, any>((state.value?.redemptions || []).map((r:any) => [r.draw_id, r]));
  const followed = new Set((state.value?.followups || []).filter((f:any) => f.note?.trim()).map((f:any) => f.draw_id));
  return records.value.filter((c:any) => c.draw?.prize_id).map((c:any) => ({
    ...c.draw, pool: c.type, source: c.source, receipt: receipts.get(c.draw.id), followed: followed.has(c.draw.id)
  })).filter((d:any) =>
    (!winnerStage.value || (winnerStage.value === "claimed" ? !!d.redeemed :
      winnerStage.value === "open" ? !d.redeemed : d.pool === "transaction" && !d.followed)) &&
    [d.name,d.id,d.prize].some(v => String(v).includes(winnerQuery.value.trim()))
  );
});
function exportWinners() {
  downloadCsv("中奖核销明细.csv", [["记录号","买家","奖池券种","奖品","券号","发券来源","领奖状态"], ...winners.value.map((d:any) =>
    [d.id,d.name,label(d.pool),d.prize,d.coupon_id,d.source,d.redeemed ? "已核销" : "待领奖"])]);
}
function exportCurrentApplications() {
  const previous = exportStatus.value;
  exportStatus.value = reviewFilter.value;
  exportTable(["报名名单","applications","name:姓名,company:企业或门店,phone:手机号,created_at:首次提交,latest_submission:最近提交,status:审核状态,reviewer:审核人,reviewed_at:审核时间"]);
  exportStatus.value = previous;
}
function exportData() {
  const rows = [
    ["单号", "展位", "买家", "金额", "状态"],
    ...visibleTransactions.value.map((t: any) => [
      t.id,
      t.booth,
      t.name,
      t.amount,
      t.status,
    ]),
  ];
  downloadCsv("成交明细.csv", rows);
}
function downloadCsv(filename: string, rows: unknown[][]) {
  const blob = new Blob(
    [
      "\ufeff" +
        rows
          .map((r) =>
            r
              .map((x: any) => '"' + String(x ?? "").replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""') + '"')
              .join(","),
          )
          .join("\r\n"),
    ],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

watch(() => route.fullPath, () => {
  if (!route.query.application) { reviewing.value = null; reviewFromInvites.value = false; }
});
watch([inviteSearch, inviteStage], () => { invitePage.value = 1; });
watch([reviewSearch, reviewFilter], () => { reviewPage.value = 1; });
const ownTitle = [
  "裂变管理",
  "裂变排行榜",
  "抽奖控制",
  "数据导出",
  "奖池库存",
  "账号管理",
  "成交核验",
  "报名名单",
];
onMounted(() => {
  refresh();
  window.addEventListener("keydown", onGlobalKey);
});
onBeforeUnmount(() => window.removeEventListener("keydown", onGlobalKey));
</script>
<template>
  <div class="carnival-workspace">
    <CarnivalCommandPalette v-model:open="paletteOpen" :items="paletteItems" />
    <div class="page-toolbar">
      <h2 v-if="!ownTitle.includes(page)">{{ page }}</h2>
      <span v-else />
      <div class="toolbar-actions">
        <el-button v-if="pendingCount" link type="primary" @click="jumpPendingReview">
          待审核 {{ pendingCount }}
        </el-button>
        <el-button @click="paletteOpen = true" title="Ctrl+K">快速查找</el-button>
        <el-button @click="refresh" title="快捷键 R">刷新数据</el-button>
      </div>
    </div>
    <el-alert v-if="notice" :title="notice" type="info" show-icon @close="notice=''" />
    <Transition name="carnival-page" mode="out-in">
      <div :key="state ? page : 'loading'" class="carnival-page-shell">
        <el-skeleton v-if="!state" :rows="8" animated />
      <template v-else-if="state && canViewCurrentPage">
      <StaffManage
        v-if="page === '账号管理'"
        :staff="state.staff"
        :api="api"
        :token="token"
        @refresh="refresh"
        @notice="(m) => (notice = m)"
      />
      <ApplicantList
        v-if="page === '报名名单' || page === '人员名单' || page === '概览'"
        :applications="state.applications"
        :files="state.files"
        :history="state.history || []"
        :api="api"
        :token="token"
        @review="(row) => openReview(row)"
      />
      <FissionManage
        v-if="page === '裂变管理' || page === '裂变排行榜'"
        :applications="state.applications"
        :invitations="state.invitations"
        :settings="state.settings"
        :api="api"
        :token="token"
        @refresh="refresh"
      />

      <Dashboard v-if="page === '数据看板'" :state="state" />
      <DataExport v-if="page === '数据导出'" :state="state" />
        <section v-if="page === '邀请记录'" class="panel">
          <h3>邀请进度</h3>
          <el-input v-model="inviteSearch" clearable aria-label="查找邀请" placeholder="输入任一方姓名或手机号" style="max-width:360px" />
          <div class="desk-shortcuts" aria-label="筛选邀请记录">
            <el-button v-for="(name, key) in {all:'全部',pending:'待审核'}" :key="key"
              :aria-pressed="inviteStage === (key === 'all' ? '' : key)" @click="inviteStage=key === 'all' ? '' : key">{{name}}</el-button>
          </div>
          <el-table :data="visibleInvites.slice((invitePage-1)*20,invitePage*20)" stripe empty-text="暂无匹配的邀请记录">
            <el-table-column prop="inviter" label="邀请人" min-width="120" />
            <el-table-column prop="invitee" label="受邀买家" min-width="120" />
            <el-table-column label="审核状态" min-width="110"><template #default="{row}"><el-tag :type="row.status === 'approved' ? 'success' : 'warning'">{{label(row.status)}}</el-tag></template></el-table-column>
            <el-table-column label="奖励" min-width="110"><template #default="{row}">{{row.rewarded_at ? '已结算' : '待结算'}}</template></el-table-column>
            <el-table-column label="操作" width="150" fixed="right"><template #default="{row}"><el-button v-if="row.status === 'pending' && row.applicant" type="primary" link @click="openReview(row.applicant,true)">审核这位买家</el-button></template></el-table-column>
          </el-table>
          <el-pagination v-model:current-page="invitePage" :total="visibleInvites.length" :page-size="20" layout="total, prev, pager, next" />
        </section>
        <Exhibitors v-if="page === '展位与额度' || page === '展商管理'" :booths="state.booths" :settings="state.settings" :api="api" :token="token" @refresh="refresh" />
        <div v-if="preview" class="veil" style="z-index:9999">
          <section class="lottery">
            <img
              alt="买家提交的材料"
              style="max-width: 75vw; max-height: 65vh"
              :src="preview"
            /><el-button @click="preview = ''">关闭预览</el-button>
          </section>
        </div>
        <section v-if="page === '资质审核'" class="panel review-workbench">
          <el-tabs v-model="reviewFilter">
            <el-tab-pane v-for="(title,status) in reviewTabs" :key="status" :name="status">
              <template #label>{{title}} <span class="review-count">{{state.applications.filter((a:any) => a.status===status).length}}</span></template>
            </el-tab-pane>
          </el-tabs>
          <div class="review-toolbar">
            <el-input v-model="reviewSearch" clearable aria-label="搜索申请" placeholder="姓名、企业名或手机号" />
            <el-date-picker v-model="reviewDates" type="daterange" value-format="YYYY-MM-DD" start-placeholder="提交开始" end-placeholder="提交结束" />
            <el-button :disabled="!applicationsInQueue.length" @click="exportCurrentApplications">导出当前名单</el-button>
            <el-button v-if="reviewFilter === 'pending'" type="primary" :disabled="!applicationsInQueue.length" @click="openReview(applicationsInQueue[0])">开始审核</el-button>
          </div>
          <el-table :data="applicationsInQueue.slice((reviewPage-1)*20,reviewPage*20)" stripe @row-dblclick="openReview($event)">
            <el-table-column label="申请人" min-width="150"><template #default="{row}"><b>{{row.name}}</b><div class="review-muted"><CopyText :text="row.phone" masked /></div></template></el-table-column>
            <el-table-column label="企业或门店" min-width="140"><template #default="{row}">{{row.company || "未填写企业"}}</template></el-table-column>
            <el-table-column label="提交时间" min-width="170"><template #default="{row}"><div>首次 {{row.created_at}}</div><div class="review-muted">最近 {{row.latest_submission || row.created_at}}</div></template></el-table-column>
            <el-table-column label="审核状态" width="100"><template #default="{row}">{{reviewTabs[row.status] || label(row.status)}}</template></el-table-column>
            <el-table-column label="审核人 / 时间" min-width="160"><template #default="{row}"><template v-if="latestReview(row.id)">{{latestReview(row.id).reviewer || "未记录"}}<div class="review-muted">{{latestReview(row.id).created}}</div></template><span v-else class="review-muted">尚未审核</span></template></el-table-column>
            <el-table-column label="资质材料" min-width="120"><template #default="{row}"><div class="review-muted">{{state.files.filter((f:any) => f.application_id===row.id).length}} 份原图 · {{row.submissions > 1 ? '含重新提交' : '首次申请'}}</div></template></el-table-column>
            <el-table-column label="操作" width="96" fixed="right"><template #default="{row}"><el-button type="primary" link @click="openReview(row)">{{row.status === 'pending' ? '审核' : '详情'}}</el-button></template></el-table-column>
            <template #empty><el-empty :image-size="72" :description="reviewSearch ? '没有找到匹配的申请' : reviewFilter === 'pending' ? '待审核已处理完' : '暂无此状态的申请'"><el-button v-if="reviewSearch" @click="reviewSearch=''">清空搜索</el-button><el-button v-else-if="reviewFilter === 'pending'" @click="reviewFilter='approved'">查看已通过</el-button></el-empty></template>
          </el-table>
          <el-pagination v-if="applicationsInQueue.length" v-model:current-page="reviewPage" :total="applicationsInQueue.length" :page-size="20" layout="total, prev, pager, next" />
          <el-drawer v-model="reviewOpen" :title="reviewing?.status === 'pending' ? '审核申请' : '申请详情'" size="min(780px, 100vw)" :close-on-click-modal="false" :close-on-press-escape="!submittingReview" :show-close="!submittingReview" append-to-body>
            <template v-if="reviewing">
              <div class="review-person"><h3>{{reviewing.name}}</h3><p>首次提交 {{reviewing.created_at}} · 最近提交 {{reviewing.latest_submission || reviewing.created_at}}</p><span>{{reviewing.phone}} · {{reviewing.company || "未填写企业"}}</span><p>凭证编号 {{reviewing.credential_number}}</p></div>
              <div v-for="h in state.history?.filter((h:any)=>h.application_id===reviewing.id)" :key="h.revision"><small>第 {{h.revision}} 次 · {{h.created}} · {{h.reviewer}} · {{label(h.decision)}} {{h.note}}</small><el-button link v-for="f in state.reviewedFiles?.filter((f:any)=>f.application_id===h.application_id && f.revision===h.revision)" @click="viewMaterial(f.file_id)">查看材料 #{{f.file_id}}</el-button></div>
              <el-alert v-if="reviewing.review_note" :title="'上次审核意见 · '+reviewing.review_note" type="info" :closable="false" />
              <div class="review-materials" v-loading="materialLoading">
                <h4>提交材料 <span class="review-muted">点击图片放大</span></h4>
                <div v-if="materialImages.length" class="review-images">
                  <div v-for="f in materialImages" :key="f.id"><el-image v-if="f.image" :src="f.image" :preview-src-list="[f.image]" preview-teleported fit="contain" /><el-alert v-else :title="f.error" type="error" :closable="false" /></div>
                </div>
                <el-empty v-else-if="!materialLoading" :image-size="50" description="买家尚未上传图片材料" />
              </div>
              <template v-if="reviewing.status === 'pending'">
                <h4>核验结果</h4>
                <div class="review-check" v-for="(step,i) in reviewSteps" :key="step">
                  <span>{{step}}</span><el-radio-group v-model="checks[i]" :aria-label="step" size="small"><el-radio-button value="通过">通过</el-radio-button><el-radio-button value="不通过">不通过</el-radio-button></el-radio-group>
                </div>
                <div class="review-decision"><h4>处理结果</h4>
                  <el-radio-group v-model="decision" aria-label="处理结果"><el-radio-button value="approved">通过</el-radio-button><el-radio-button  value="supplement">退回补件</el-radio-button><el-radio-button value="rejected">驳回</el-radio-button></el-radio-group>
                  <el-alert v-if="decision === 'approved'" class="review-note-hint" type="success" :closable="false" show-icon title="已自动勾选上方三项「通过」，无需填写意见，点「提交审核结果」即可。" />
                  <template v-else-if="decision === 'supplement' || decision === 'rejected'">
                    <p class="review-quick-label">常用意见（点选即替换下方内容，可再编辑）</p>
                    <div class="review-quick-notes">
                      <el-button v-for="note in reviewQuickNotes" :key="note" size="small" @click="applyQuickNote(note)">{{ note }}</el-button>
                    </div>
                    <el-input v-model="reviewNote" type="textarea" :rows="3" aria-label="审核意见" placeholder="补件或驳回时必填，可选用上方快捷意见" />
                  </template>
                </div>
                <el-alert v-if="reviewError" :title="reviewError" type="error" :closable="false" />
              </template>
            </template>
            <template #footer>
              <div v-if="reviewing?.status === 'pending'" class="review-footer">
                <el-checkbox v-if="!reviewFromInvites" v-model="nextAfterReview">提交后审核下一位</el-checkbox>
                <el-button type="primary" :loading="submittingReview" :disabled="!decision || (decision === 'approved' && !checksPassed) || (decision !== 'approved' && !reviewNote.trim())" @click="submitReview">提交审核结果</el-button>
              </div>
              <el-button v-else @click="closeReview">关闭详情</el-button>
            </template>
          </el-drawer>
        </section>
        
        
        <TransactionVerify
          v-if="page === '成交核验'"
          :transactions="state.transactions"
          :evidence="state.evidence"
          :api="api"
          :token="token"
          @notice="(m) => (notice = m)"
        />
        <PrizeStock
          v-if="page === '奖池库存'"
          :prizes="state.prizes"
          :draws="state.draws"
          :rates="state.rates"
          :api="api"
          :token="token"
          @refresh="refresh"
          @notice="(m) => (notice = m)"
        />
      <DrawControl
        v-if="page === '抽奖控制'"
        :settings="state.settings"
        :api="api"
        :token="token"
        @refresh="refresh"
      />

      
      
      
      
      

      </template>
      <el-empty
        v-else-if="state && !canViewCurrentPage"
        class="no-permission"
        description="当前账号无权限查看此页面。操作员可使用：报名名单、资质审核、数据导出。"
      >
        <el-button type="primary" @click="goCarnivalPage(router, '报名名单')">前往报名名单</el-button>
      </el-empty>
      </div>
    </Transition>
  </div>
</template>




<style scoped>
.carnival-workspace { box-sizing: border-box; color:#253732 }
.carnival-workspace :deep(.form input),
.carnival-workspace :deep(.form select),
.form input:not([type=checkbox]),
.form select { font:inherit; border:1px solid #cbd5cf; border-radius:7px; padding:7px 12px; background:white; color:inherit }
h3,h4 { margin:0 0 12px; line-height:1.35 }
.workspace { display:grid; grid-template-columns:210px minmax(0,1fr); min-height:100vh }
aside { background:#183c32; color:white; padding:28px 18px; position:sticky; top:0; height:100dvh; overflow:auto }
aside strong { font-size:19px } aside small,.record small { display:block; opacity:.78 }
nav { margin:22px 0 } nav button { display:block; width:100%; background:none; color:#e0ede7; border:0; text-align:left; padding:7px 14px }
nav button:hover,nav [aria-current=page] { background:#315649; color:white }
main { padding:clamp(18px,4vw,56px); min-width:0 } header,.record,.actions { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap }
header { margin-bottom:24px } header h1 { margin:0 }
.panel,.stats>div { background:white; border:1px solid #dae2db; border-radius:14px; padding:24px; margin-bottom:18px }
.stats,.conversion-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:12px }
.stats strong,.conversion-grid strong { display:block; font-size:28px } .stats small,.stats p,.panel p { font-size:14px; color:#53665c }
.conversion-grid article,.notice,.timing { background:#edf3ed; padding:14px; border-radius:8px }
.form label { display:block; margin:14px 0 } .form input:not([type=checkbox]),.form select { display:block; width:min(100%,410px); margin-top:6px }
.primary { background:#20604b; color:white; border-color:#20604b } .record { border-bottom:1px solid #e1e8e3; padding:14px 0; overflow-wrap:anywhere }
.tag { font-size:12px; padding:3px 7px; background:#e9f1e9; border-radius:4px }
.login { min-height:100dvh; display:grid; place-items:center } .login form { width:min(100%,390px); padding:32px } .login h1 { margin-top:10px }
.veil { position:fixed; inset:0; background:#192a24aa; display:grid; place-items:center; z-index:3 } .lottery { background:white; padding:18px } .lottery img { display:block }
@media(max-width:760px){ .workspace { display:block } aside { position:static; height:auto; padding:15px } nav { display:flex; overflow:auto; margin:10px 0 } nav button { white-space:nowrap; width:auto } .panel { padding:16px } }
.desk-shortcuts { display:flex; flex-wrap:wrap; gap:8px; margin:12px 0 }
.desk-shortcuts [aria-pressed=true] { background:#20604b; border-color:#20604b; color:white }

.no-permission { padding: 48px 24px; }
.carnival-workspace{padding:8px}.page-toolbar{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;gap:12px;flex-wrap:wrap}.toolbar-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.el-button{margin-left:0} .record{gap:16px}.panel{box-shadow:0 2px 12px #182b3205}
 .review-workbench{padding:12px 20px 20px;border-radius:10px}
.review-toolbar{display:flex;gap:12px;margin:4px 0 18px}.review-toolbar .el-input{flex:1}
.review-count{margin-left:7px;font-size:12px;color:#788981;font-variant-numeric:tabular-nums}
.review-muted{font-size:12px;color:#7d8984;font-weight:400;margin-top:3px}
.review-person{line-height:1.8;margin-bottom:20px}.review-person p{color:#68766f;overflow-wrap:anywhere}
.review-materials{margin:22px 0;min-height:100px}.review-images{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.review-images .el-image{height:180px;width:100%;border:1px solid #e3e9e5;border-radius:8px;background:#f5f7f5}
.review-check{display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid #edf0ed}
.review-decision{margin:24px 0 12px}.review-decision .el-textarea{margin-top:14px}
.review-note-hint{margin-top:14px}
.review-quick-label{margin:14px 0 8px;font-size:13px;color:#68766f}
.review-quick-notes{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:4px}
.review-quick-notes .el-button{margin:0;max-width:100%;white-space:normal;height:auto;padding:6px 12px;line-height:1.4}
.review-footer{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.review-workbench :deep(.el-tabs__item){padding:0 12px;font-size:14px}
.review-workbench :deep(.el-table__cell){padding:14px 0}
.review-workbench .el-pagination,.panel .el-pagination{margin-top:16px}
.review-workbench :deep(.el-table__empty-text){line-height:1.5}
.evidence-block{padding:8px 0;border-bottom:1px solid #eef2ef;line-height:1.6}.evidence-block:last-child{border-bottom:0}
</style>

