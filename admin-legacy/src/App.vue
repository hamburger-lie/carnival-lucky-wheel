<script setup lang="ts">
import VenueGate from "./VenueGate.vue";
import { computed, onMounted, ref } from "vue";
const pages = [
    "概览",
    "资质审核",
    "现场签到",
    "奖池库存",
    "发券流水",
    "领奖核销",
    "邀请记录",
    "展位配额",
    "成交明细",
    "纸单补录",
    "活动设置",
    "操作日志",
    "数据报表",
    "排除名单",
    "接口模拟",
];
const page = ref("概览");
const api = import.meta.env.VITE_CARNIVAL_API || "http://127.0.0.1:3000";
const key = "carnival-admin-session";
const token = ref(localStorage.getItem(key) || "");
const loginForm = ref({phone: "", password: ""});
const notice = ref("");
const state = ref<any>(null);
const inviteSearch = ref("");
const inviteStage = ref("");
const invitationRows = computed(() => {
  if (!state.value) return [];
  const buyers = new Map<number,any>(state.value.applications.map((a:any) => [a.user_id,a]));
  const arrived = new Set(state.value.coupons.filter((c: any) => c.source_type === "checkin").map((c: any) => c.user_id));
  const purchased = new Set(state.value.transactions.filter((t: any) => t.status === "confirmed").map((t: any) => t.buyer_id));
  return state.value.invitations.map((i: any) => ({
    ...i, applicant: buyers.get(i.invitee_id), sender: buyers.get(i.inviter_id), arrived: arrived.has(i.invitee_id), purchased: purchased.has(i.invitee_id),
  }));
});
const visibleInvites = computed(() => invitationRows.value.filter((i: any) =>
  [i.inviter, i.invitee, i.applicant?.phone, i.sender?.phone].some(value => String(value || "").includes(inviteSearch.value.trim())) &&
  (!inviteStage.value || (inviteStage.value === "pending" && i.status === "pending") || (inviteStage.value === "arrived" && i.arrived) || (inviteStage.value === "purchased" && i.purchased))
));
const pending = ref(false);
function logout() {
  localStorage.removeItem(key);
  token.value = "";
  state.value = null;
  preview.value = "";
  reviewing.value = null;
  page.value = "概览";
  notice.value = "";
}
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
    if (!data.funnel) { logout(); throw Error("请使用管理员账号登录"); }
    state.value = data;
    config.value = {...config.value, ...data.settings};
  } catch (e: any) { notice.value = e.message; }
}
async function signIn() {
  if (pending.value) return;
  pending.value = true;
  notice.value = "";
  try {
    const response = await fetch(api + "/login", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(loginForm.value)});
    const data = await response.json();
    if (!response.ok) throw Error(data.message || "登录失败");
    if (data.role !== "admin") throw Error("请使用管理员账号登录");
    token.value = data.token;
    localStorage.setItem(key, data.token);
    loginForm.value.password = "";
    await refresh();
  } catch (e: any) { notice.value = e.message; }
  finally { pending.value = false; }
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
const preview = ref(""),
  quotas = ref<Record<number, number>>({});
const reviewSteps = ["材料完整清晰", "凭证真实性", "去重与名单核对"];
const checks = ref<string[]>([]);
const checksPassed = computed(() => reviewSteps.every((_, index) => checks.value[index] === "通过"));
const deskSearch = ref("");
const reviewSearch = ref("");
function maskPhone(value: string) {
  return String(value || "").replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
}
function matchesApplicant(a: any, query: string) {
  const term = query.trim();
  if (/^CARNIVAL-/i.test(term)) return term.toUpperCase() === "CARNIVAL-" + a.user_id;
  return [a.name, a.phone, a.credential_number].some(value => String(value || "").includes(term));
}
const reviewFilter = ref("pending");
const reviewing = ref<any>(null);
const decision = ref("");
const reviewNote = ref("");
const submittingReview = ref(false);
const applicationsInQueue = computed(() =>
  (state.value?.applications || []).filter((a: any) => a.status === reviewFilter.value && matchesApplicant(a, reviewSearch.value))
);
const reviewFromInvites = ref(false);
function closeReview() {
  reviewing.value = null;
  if (reviewFromInvites.value) page.value = "邀请记录";
  reviewFromInvites.value = false;
}
function openReview(application: any, fromInvites = false) {
  reviewFromInvites.value = fromInvites;
  reviewFilter.value = "pending";
  page.value = "资质审核";
  reviewing.value = application;
  checks.value = ["未核验", "未核验", "未核验"];
  decision.value = "";
  reviewNote.value = "";
  notice.value = "";
}
async function submitReview() {
  if (submittingReview.value || !reviewing.value || !decision.value) return;
  submittingReview.value = true;
  const a = reviewing.value;
  try {
    await action("review", { id: a.id, submissions: a.submissions, status: decision.value, checks: Object.fromEntries(reviewSteps.map((step, i) => [step, checks.value[i]])), note: reviewNote.value.trim() }, "人工审核结果已保存");
    await refresh();
    const current = state.value?.applications.find((item: any) => item.id === a.id);
    if (!current || current.status !== "pending" || current.submissions !== a.submissions) closeReview();
  } finally { submittingReview.value = false; }
}
async function viewMaterial(id: number) {
  const r = await fetch(api + "/material/" + id, { headers: authorization() });
  if (r.ok) preview.value = (await r.json()).image;
}
const prizeForm = ref({
  id: 0,
  name: "",
  pool: "qualification",
  total: 1,
  weight: 0,
  probability: 0,
  image: "",
  description: "",
  prize_date: "",
});
function editPrize(p: any) {
  prizeForm.value = {
    id: p.id,
    name: p.name,
    pool: p.pool,
    total: p.total,
    weight: p.weight,
    probability:
      (state.value.rates?.find((r: any) => r.prize_id === p.id)?.basis_points ||
        0) / 10000,
    image: p.image || "",
    description: p.description || "",
    prize_date: p.prize_date?.slice(0, 10) || "",
  };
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

onMounted(refresh);
</script>
<template>
  <main v-if="!token" class="login">
    <form class="panel form" @submit.prevent="signIn">
      <small>万有引力嘉年华</small><h1>主办方登录</h1>
      <label>管理员手机号<input required autocomplete="username" v-model="loginForm.phone"></label>
      <label>密码<input required type="password" autocomplete="current-password" v-model="loginForm.password"></label>
      <p v-if="notice" role="alert">{{ notice }}</p>
      <button class="primary" :disabled="pending">{{ pending ? '登录中…' : '进入管理后台' }}</button>
    </form>
  </main>
  <div v-else class="workspace">
    <aside><strong>万有引力嘉年华</strong><small>主办方工作台</small>
      <nav aria-label="后台导航"><button v-for="item in pages" :aria-current="page === item ? 'page' : undefined" @click="page=item; notice=''">{{item}}</button></nav>
      <button @click="logout">退出登录</button>
    </aside>
    <main><header><h1>{{page}}</h1><button @click="refresh">刷新数据</button></header>
      <p v-if="notice" role="status" class="notice">{{notice}}</p>
      <template v-if="state">
      <template v-if="page === '概览'">
          <div class="stats">
            <div>
              <span>报名人数</span
              ><strong
                >{{ state.applications.length }}<small> 人</small></strong
              >
              <p>↗ 已提交的资质登记</p>
            </div>
            <div>
              <span>已发放券</span
              ><strong>{{ state.coupons.length }}<small> 张</small></strong>
              <p>↗ 资格券与成交券</p>
            </div>
            <div>
              <span>成交开单</span
              ><strong
                >{{ state.transactions.length }}<small> 笔</small></strong
              >
              <p>↗ 展商提交的交易</p>
            </div>
            <div>
              <span>抽奖记录</span
              ><strong>{{ state.draws.length }}<small> 次</small></strong>
              <p>↗ 两个奖池的抽奖</p>
            </div>
          </div>
<section class="panel"><h3>常用操作</h3><div class="desk-shortcuts">
        <button class="primary" @click="reviewing=null;reviewFilter='pending';reviewSearch='';page='资质审核'">审核报名（{{state.applications.filter((a:any) => a.status==='pending').length}} 人待审）</button>
        <button v-for="item in ['邀请记录','现场签到','领奖核销','活动设置']" :key="item" @click="page=item">{{item === '活动设置' ? '修改活动页面' : item}}</button>
        </div></section>
      </template>
        <section v-if="page === '邀请记录'" class="panel">
          <h3>邀请进度</h3>
          <p>受邀登记 {{ invitationRows.length }} 人 · 已签到 {{ invitationRows.filter((i:any) => i.arrived).length }} 人 · 已确认成交 {{ invitationRows.filter((i:any) => i.purchased).length }} 人</p>
          <label>查找邀请 <input v-model="inviteSearch" placeholder="输入任一方姓名或手机号"></label>
          <div class="desk-shortcuts" aria-label="筛选邀请记录">
            <button v-for="(name, key) in {all:'全部',pending:'待审核',arrived:'已签到',purchased:'已成交'}" :key="key"
              :aria-pressed="inviteStage === (key === 'all' ? '' : key)" @click="inviteStage=key === 'all' ? '' : key">{{name}}</button>
          </div>
          <div
            v-for="i in visibleInvites" :key="i.id"
            class="record"
          >
            <div>
              <b>{{ i.inviter }} 邀请了 {{ i.invitee }}</b
              ><small
                >{{ label(i.status) }} ·
                {{ i.rewarded_at ? "已结算奖励" : "尚未结算" }} · {{ i.arrived ? "已签到" : "尚无签到记录" }} · {{ i.purchased ? "已确认成交" : "尚无确认成交" }}</small
              >
            </div>
            <button v-if="i.status === 'pending' && i.applicant" @click="openReview(i.applicant,true)">审核这位买家</button>
          </div>
          <p
            v-if="
              !visibleInvites.length
            "
          >
            暂无匹配的邀请记录
          </p>
        </section>
        <div v-if="page === '展位配额'" class="panel">
          <div v-for="b in state.booths" class="record">
            <div>
              <b>{{ b.name }}</b><small
                >{{ b.area }} ㎡ · 已占用 {{ b.used }} / {{ b.quota }}</small
              >
            </div>
            <label
              >新配额
              <input
                type="number"
                min="0"
                v-model.number="quotas[b.id]" /></label
            ><button
              @click="
                action('quota', { id: b.id, quota: quotas[b.id] }, '配额已更新')
              "
            >
              保存配额
            </button>
          </div>
        </div>
        <div v-if="preview" class="veil">
          <section class="lottery">
            <img
              alt="买家提交的材料"
              style="max-width: 75vw; max-height: 65vh"
              :src="preview"
            /><button @click="preview = ''">关闭预览</button>
          </section>
        </div>
        <section v-if="page === '资质审核'" class="panel form">
          <h3>人工审核</h3><label>查询申请<input v-model="reviewSearch" placeholder="姓名、手机号或凭证编号"></label>
          <label>申请状态
            <select v-model="reviewFilter" @change="reviewing=null">
              <option value="pending">待人工审核</option><option value="supplement">等待买家补件</option>
              <option value="approved">已通过</option><option value="rejected">已驳回</option>
            </select>
          </label>
          <article v-if="reviewing" class="timing">
            <h3>{{reviewing.name}} · 申请 #{{reviewing.id}}</h3>
            <p>{{reviewing.phone}} · {{reviewing.sector}} · 凭证编号 {{reviewing.credential_number}}</p>
            <p>{{reviewing.submissions > 1 ? '已补件，等待复审' : '首次提交'}}<span v-if="reviewing.review_note"> · 上次意见：{{reviewing.review_note}}</span></p>
            <button v-for="f in state.files.filter((f:any) => f.application_id === reviewing.id)" :key="f.id" @click="viewMaterial(f.id)">查看材料 #{{f.id}}</button>
            <p v-if="!state.files.some((f:any) => f.application_id === reviewing.id)">未上传图片材料</p>
            <fieldset><legend>人工核验记录</legend><label v-for="(step,i) in reviewSteps" :key="step">{{step}}<select v-model="checks[i]"><option>未核验</option><option>通过</option><option>不通过</option></select></label></fieldset>
            <label>审核决定<select v-model="decision"><option value="" disabled>请选择</option><option value="approved">通过</option><option v-if="reviewing.submissions < 2" value="supplement">退回补件</option><option value="rejected">驳回</option></select></label>
            <label>给买家的审核意见<input v-model="reviewNote" placeholder="退回补件或驳回时必填"></label>
            <button class="primary" :disabled="submittingReview || !decision || (decision === 'approved' && !checksPassed) || (decision !== 'approved' && !reviewNote.trim())" @click="submitReview">确认提交审核结果</button>
            <button :disabled="submittingReview" @click="closeReview">{{reviewFromInvites ? "返回邀请记录" : "返回审核列表"}}</button>
          </article>
          <template v-else>
            <div v-for="a in applicationsInQueue" :key="a.id" class="record">
              <div><b>{{a.name}}</b><small>{{maskPhone(a.phone)}} · {{a.sector}} · {{a.submissions > 1 ? '补件申请' : '首次申请'}}</small><small v-if="a.review_note">审核意见：{{a.review_note}}</small></div>
              <button v-if="a.status === 'pending'" @click="openReview(a)">查看并审核</button>
            </div>
            <p v-if="!applicationsInQueue.length">当前没有此状态的申请</p>
          </template>
        </section>
        <VenueGate v-if="page === '现场签到'" :api="api" :token="token" />
        <div v-if="page === '现场签到'" class="panel">
          <label>核对到场买家 <input v-model="deskSearch" placeholder="输入资格码、手机号或姓名"></label>
          <p v-if="!deskApplicants.length">未找到已通过审核的买家</p>
          <div v-for="a in deskApplicants" :key="a.id" class="record">
            <div>
              <b
                >{{ a.name }} <span class="tag">{{ label(a.status) }}</span></b
              ><small>{{ maskPhone(a.phone) }}</small>
            </div>
            <button
              class="primary"
              @click="
                action(
                  'checkin',
                  { userId: a.user_id },
                  '签到成功，已发放资格券',
                )
              "
            >
              签到并发券
            </button>
          </div>
        </div>
<div v-if="page === '成交明细'" class="panel"><div v-for="t in state.transactions" class="record">
            <div>
              <b
                >{{ t.booth }} · ¥{{ t.amount }}
                <span class="tag">{{ label(t.status) }}</span></b
              ><small>{{ t.name }} · {{ maskPhone(t.phone) }} · 单号 {{ t.id }}</small
              ><button
                v-if="t.status === 'pending'"
                @click="
                  action('cancel', { id: t.id }, '开单已取消，配额已释放')
                "
              >
                取消开单
              </button>
            </div>
          </div>
          <p v-if="!state.transactions.length" class="empty">暂无交易记录</p>
        </div>
<section v-if="page === '发券流水'" class="panel">
          <div class="actions"><input aria-label="查发券流水" v-model="ledgerSearch" placeholder="买家、券号或来源">
          <select aria-label="券种" v-model="ledgerPool"><option value="">全部券种</option><option value="qualification">资格券</option><option value="transaction">成交券</option></select>
          <select aria-label="券状态" v-model="ledgerStatus"><option value="">全部状态</option><option value="available">可使用</option><option value="used">已使用</option></select></div>
          <p>共 {{filteredLedger.length}} 张</p>
          <article class="record" v-for="c in filteredLedger.slice(0,ledgerLimit)" :key="c.id">
            <div><b>#{{c.id}} · {{label(c.type)}} · {{c.owner}}</b><small>{{c.source}} #{{c.source_id}} · {{c.created_at}}</small></div>
            <span>{{label(c.status)}}<small v-if="c.draw">开奖 #{{c.draw.id}} · {{c.draw.prize || '未中奖'}}</small></span>
          </article>
          <button v-if="filteredLedger.length > ledgerLimit" @click="ledgerLimit+=50">显示更多</button>
        </section>
        <div v-if="page === '领奖核销'" class="panel">
          <div class="actions"><input v-model="winnerQuery" aria-label="查中奖记录" placeholder="姓名、中奖记录号或奖品">
          <select v-model="winnerStage" aria-label="领奖进度"><option value="">全部中奖记录</option><option value="open">待领奖</option><option value="claimed">已核销</option><option value="follow">成交大奖待回访</option></select>
          <button @click="exportWinners" :disabled="!winners.length">导出筛选名单</button>
          <button @click="publicPreview=!publicPreview">{{publicPreview ? '返回核销操作' : '预览脱敏公示名单'}}</button></div>
          <p>共 {{winners.length}} 条中奖记录</p>
          <template v-if="publicPreview"><h3>中奖公示预览</h3><div v-for="d in winners" :key="d.id" class="record"><b>{{Array.from(d.name || '买家')[0]}}＊＊</b>{{d.prize}}</div></template>
          <template v-else><div v-for="d in winners" :key="d.id" class="record">
            <div>
              <b
                >{{ d.prize || "未中奖" }}
                <span class="tag">{{
                  !d.prize ? "未中奖" : d.redeemed ? "已核销" : "待领奖"
                }}</span></b
              ><small>{{ d.name }} · 记录 #{{ d.id }} · {{label(d.pool)}} #{{d.coupon_id}} · {{d.source}}</small><small v-if="d.receipt">核销人 {{d.receipt.operator}} · {{d.receipt.created_at}}</small>
            </div>
            <button
              v-if="page === '领奖核销' && d.prize && !d.redeemed"
              class="primary"
              @click="action('redeem', { id: d.id }, '核销成功')"
            >
              确认核销
            </button>
            <div v-if="page === '领奖核销' && d.prize">
              <input v-model="followNote[d.id]" placeholder="回访记录" /><button :disabled="!followNote[d.id]?.trim()"
                @click="
                  action(
                    'followup',
                    { id: d.id, note: followNote[d.id], status: '已回访' },
                    '回访已保存',
                  )
                "
              >
                保存回访</button
              ><small>{{
                (state.followups || []).find((f: any) => f.draw_id === d.id)
                  ?.note
              }}</small>
            </div>
          </div>
          </template><p v-if="!winners.length" class="empty">暂无匹配的中奖记录</p>
        </div>
        <div v-if="page === '奖池库存'" class="panel form">
          <h3>{{ prizeForm.id ? "编辑奖品" : "添加奖品" }}</h3>
          <p>
            常规奖池各奖品百分比合计不得超过
            100%，缺货概率计入未中奖。成交池按活动设置中的时段，每天随机释放一个名额。
          </p>
          <label
            >奖池<select v-model="prizeForm.pool" :disabled="!!prizeForm.id">
              <option value="qualification">常规奖池</option>
              <option value="transaction">成交奖池</option>
            </select></label
          ><label>奖品名称<input v-model="prizeForm.name" /></label>
          <label>奖品图片地址<input v-model="prizeForm.image" placeholder="HTTPS 图片地址" /></label>
          ><label
            >奖品及服务权益详情<textarea
              v-model="prizeForm.description"
            ></textarea></label
          ><label
            >适用日期（留空为整个展期）<input
              type="date"
              v-model="prizeForm.prize_date" /></label
          ><label
            >总库存<input
              type="number"
              min="0"
              v-model.number="prizeForm.total" /></label
          ><label
            >中奖概率 %（最多四位小数）<input
              type="number"
              min="0"
              v-model.number="prizeForm.probability" /></label
          ><button
            class="primary"
            @click="action('prizes', prizeForm, '奖品配置已保存')"
          >
            保存配置
          </button>
          <button
            class="ghost"
            @click="
              prizeForm = {
                id: 0,
                name: '',
                pool: 'qualification',
                total: 1,
                weight: 0,
                probability: 0,
                image: '',
                description: '',
                prize_date: '',
              }
            "
          >
            新建奖品
          </button>
        </div>
        <div v-if="page === '奖池库存'" class="panel">
          <div v-for="p in state.prizes" class="record">
            <div>
              <b
                >{{ p.name }} <span class="tag">{{ label(p.pool) }}</span></b
              ><small>奖品编号 #{{ p.id }}</small>
            </div>
            <strong>剩余 {{ p.remaining }} / {{ p.total }}</strong
            ><button class="ghost" @click="editPrize(p)">编辑</button>
          </div>
        </div>
      <section v-if="page === '活动设置'" class="panel form">
        <fieldset>
          <legend>抽奖界面</legend>
          <label>活动标题<input maxlength="30" v-model="config.appearance.title" placeholder="幸运大转盘"></label>
          <label>活动主图<input v-model="config.appearance.banner" placeholder="HTTPS 图片地址"></label>
          <label>主题色 <input type="color" :value="config.appearance.color || '#bf451d'" @input="config.appearance.color = ($event.target as HTMLInputElement).value"></label>
          <button @click="config.appearance.color = ''">恢复默认色</button>
          <label>正式抽奖按钮文案<input maxlength="18" v-model="config.appearance.drawLabel" placeholder="使用 1 张券抽奖"></label>
        </fieldset>
        <h3>展会时间及现场接口模拟</h3>
        <div class="timing">
          <h4>成交大奖释放时间</h4>
          <p v-for="r in state.releases">
            {{ r.day }} · {{ formatMinute(r.release_minute) }} 释放 ·
            {{ r.prize_id ? "已开出" : "等待领取" }}
          </p>
          <p>
            每天在这个时段随机释放一个名额。更改影响后续生成的计划，当日已生成的释放时间保持有效。
          </p>
          <label
            >开始时间<input
              type="time"
              :value="formatMinute(config.releaseStart)"
              @input="
                config.releaseStart = parseMinute(
                  ($event.target as HTMLInputElement).value,
                )
              " /></label
          ><label
            >结束时间<input
              type="time"
              :value="formatMinute(config.releaseEnd)"
              @input="
                config.releaseEnd = parseMinute(
                  ($event.target as HTMLInputElement).value,
                )
              " /></label
          ><label
            >模拟当前时间<input
              type="time"
              :value="formatMinute(config.simulationMinute)"
              @input="
                config.simulationMinute = parseMinute(
                  ($event.target as HTMLInputElement).value,
                )
              "
          /></label>
        </div>
        <label>开始日期<input type="date" v-model="config.start" /></label
        ><label>结束日期<input type="date" v-model="config.end" /></label
        ><label
          ><input
            type="checkbox"
            v-model="config.simulation"
          />使用模拟日期</label
        ><label>当前模拟日期<input type="date" v-model="config.date" /></label
        ><button
          class="primary"
          @click="action('settings', config, '活动设置已保存')"
        >
          保存活动设置
        </button>
        <p>
          保存后签到、抽奖及每日限额使用该日期。当前生效日期
          {{ state.settings?.date }}
        </p>
      </section>
      <section v-if="page === '纸单补录'" class="panel form">
        <h3>纸质凭证补录</h3>
        <label>统一编号<input v-model="paperForm.number" /></label
        ><label
          >类型<select v-model="paperForm.kind">
            <option value="qualification">资格券</option>
            <option value="transaction">成交单</option>
          </select></label
        ><label
          >买家<select v-model="paperForm.userId">
            <option v-for="a in state.applications" :value="a.user_id">
              {{ a.name }} · {{ maskPhone(a.phone) }}
            </option>
          </select></label
        ><template v-if="paperForm.kind === 'transaction'"
          ><label
            >展位<select v-model="paperForm.boothId">
              <option v-for="b in state.booths" :value="b.id">
                {{ b.name }}
              </option>
            </select></label
          ><label>手机号<input v-model="paperForm.phone" /></label
          ><label
            >金额<input
              type="number"
              v-model.number="paperForm.amount" /></label
          ><label
            ><input
              type="checkbox"
              v-model="paperForm.signed"
            />已核对双方纸质签名</label
          ></template
        ><button
          class="primary"
          @click="action('paper', paperForm, '补录已处理，重复编号沿用原记录')"
        >
          提交补录
        </button>
        <p v-for="p in state.paper">{{ p.number }} · {{ label(p.kind) }}</p>
      </section>
      <section v-if="page === '操作日志'" class="panel">
        <h3>操作日志</h3>
        <div class="record" v-for="e in state.events">
          <div>
            <b>#{{ e.id }} · {{ e.action }} · {{ e.status }}</b
            ><small>操作人 {{ e.actor }} · {{ e.role }} · {{ e.created }}</small
            ><small>{{ e.body }}</small>
          </div>
        </div>
      </section>
      <section v-if="page === '数据报表'" class="panel">
        <div v-if="state.funnel" class="conversion-board">
          <h3>到场与邀请转化</h3>
          <p>
            本地数据库累计记录，包含测试数据。浏览自本次埋点启用后累计，按浏览器标识去重；登记、审核和到场为已有业务记录累计。两者统计起点不同，不计算浏览到登记转化率。
          </p>
          <div class="conversion-grid">
            <article
              v-for="(name, key) in {
                visits: '活动浏览标识数',
                registrations: '已登记买家',
                approved: '审核通过买家',
                arrived: '已到场买家',
                inviteOpens: '邀请页浏览标识数',
                invited: '受邀登记买家',
                invitedApproved: '受邀审核通过买家',
              }"
            >
              <small>{{ name }}</small
              ><strong>{{ state.funnel[key] }}</strong>
            </article>
          </div>
          <p>
            审核通过者到场率
            {{
              state.funnel.approved
                ? (
                    (state.funnel.arrived / state.funnel.approved) *
                    100
                  ).toFixed(1) + "%"
                : "—"
            }}
            · 受邀登记审核通过率
            {{
              state.funnel.invited
                ? (
                    (state.funnel.invitedApproved / state.funnel.invited) *
                    100
                  ).toFixed(1) + "%"
                : "—"
            }}
          </p>
        </div>
        <h3>成交统计</h3>
        <div class="actions">
          <button
            class="ghost"
            :disabled="reportPage <= 1"
            @click="reportPage--"
          >
            上一页</button
          ><span>第 {{ reportPage }} 页</span
          ><button
            class="ghost"
            :disabled="reportPage * 20 >= visibleTransactions.length"
            @click="reportPage++"
          >
            下一页
          </button>
        </div>
        <input
          v-model="filters.text"
          placeholder="搜索买家、展位、单号"
        /><select v-model="filters.status">
          <option value="">全部状态</option>
          <option value="confirmed">已确认</option>
          <option value="pending">待确认</option>
          <option value="cancelled">已取消</option></select
        ><button class="ghost" @click="exportData">导出当前明细</button>
        <p>
          {{ visibleTransactions.length }} 笔 · 已确认金额 ¥{{
            visibleTransactions
              .filter((t: any) => t.status === "confirmed")
              .reduce((v: number, t: any) => v + Number(t.amount), 0)
          }}
        </p>
        <div
          class="record"
          v-for="t in visibleTransactions.slice(
            (reportPage - 1) * 20,
            reportPage * 20,
          )"
        >
          <b>#{{ t.id }} {{ t.booth }}</b
          ><span>{{ t.name }} · ¥{{ t.amount }} · {{ label(t.status) }}</span>
        </div>
      </section>
      <section v-if="page === '排除名单'" class="panel form">
        <h3>排除名单</h3>
        <label>手机号<input v-model="excluded.phone" /></label
        ><label>原因<input v-model="excluded.reason" /></label
        ><button class="primary" @click="action('exclude', excluded, '已保存')">
          加入名单
        </button>
        <div v-for="e in state.excluded" class="record">
          <span>{{ e.phone }} · {{ e.reason }}</span
          ><button
            @click="
              action('exclude', { phone: e.phone, remove: true }, '已移除')
            "
          >
            移除
          </button>
        </div>
      </section>
      <section v-if="page === '接口模拟'" class="panel form">
        <h3>现场接口模拟</h3>
        <p>启用活动设置中的模拟模式后，可测试短信及闸机到场回调。</p>
        <label
          >买家<select v-model="paperForm.userId">
            <option v-for="a in state.applications" :value="a.user_id">
              {{ a.name }} · {{ maskPhone(a.phone) }}
            </option>
          </select></label
        ><button
          class="primary"
          @click="
            action(
              'simulate',
              { kind: 'sms', userId: paperForm.userId },
              '通知已生成',
            )
          "
        >
          模拟短信通知
        </button>
        <button
          class="primary"
          @click="
            action(
              'simulate',
              { kind: 'gate', userId: paperForm.userId },
              '闸机回调签到成功',
            )
          "
        >
          模拟扫描资格码入场
        </button>
      </section>

      </template>
    </main>
  </div>
</template>



