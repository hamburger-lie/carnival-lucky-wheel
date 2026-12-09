<script setup lang="ts">
import {
  CircleDot,
  ClipboardList,
  Ticket,
  ArrowLeftRight,
  Gift,
  UsersRound,
} from "lucide-vue-next";
import InvitePage from "./InvitePage.vue";
import PrizeWheel from "./PrizeWheel.vue";
import { ref, onMounted, computed } from "vue";
const role = ref("买家"),
  page = ref("概览"),
  state = ref<any>({
    applications: [],
    booths: [],
    transactions: [],
    coupons: [],
    prizes: [],
    draws: [],
    invitations: [],
  }),
  notice = ref("");
const buyer = ref(3),
  form = ref({ name: "", company: "", phone: "", credential: "", sector: "专业美容院线" }),
  order = ref({ phone: "13800000002", amount: 500, boothId: 1, image: "" }),
  dealForm = ref({ dealCode: "", amount: 500, image: "" }),
  dealBusy = ref(false);
const api = import.meta.env.VITE_CARNIVAL_API || "http://127.0.0.1:3000";
const session = ref<any>(
  JSON.parse(localStorage.getItem("carnival-session") || "null"),
);
const loginForm = ref({
  phone: "13800000002",
  password: "Carnival2027!",
});
const loginError = ref("");
function storeSession(value: any) {
  if (!["buyer", "merchant"].includes(value.role)) {
    localStorage.removeItem("carnival-session");
    session.value = null;
    return;
  }
  const id = value.id ?? value.userId;
  const normalized = { ...value, id };
  session.value = normalized;
  localStorage.setItem("carnival-session", JSON.stringify(normalized));
  if (value.role === "buyer") {
    role.value = "买家";
    buyer.value = id;
    if (value.phone) form.value.phone = value.phone;
    if (value.name) form.value.name = value.name;
  } else role.value = "展商";
}
async function mpAuth(phone: string, name?: string) {
  const response = await fetch(api + "/auth/miniprogram", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: phone.trim(), name: name?.trim() || undefined }),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.message || "免登失败");
  storeSession({ ...value, role: "buyer" });
  return value;
}
if (session.value) storeSession(session.value);
async function buyerMpSignIn() {
  try {
    await mpAuth(loginForm.value.phone, form.value.name);
    loginError.value = "";
    await refresh();
  } catch (e: any) {
    loginError.value = e.message;
  }
}
async function signIn() {
  if (role.value === "买家") {
    await buyerMpSignIn();
    return;
  }
  try {
    const response = await fetch(api + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(loginForm.value),
    });
    const value = await response.json();
    if (!response.ok) throw Error(value.message);
    if (value.role === "admin") throw Error("请从主办方后台登录");
    storeSession(value);
    loginError.value = "";
    await refresh();
  } catch (e: any) {
    loginError.value = e.message;
  }
}
const visitor = localStorage.getItem("carnival-visitor") || crypto.randomUUID();
localStorage.setItem("carnival-visitor", visitor);
function track(event: string) {
  fetch(api + "/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitor, event }),
  }).catch(() => {});
}
async function loadActivity() {
  const response = await fetch(api + "/activity");
  if (!response.ok) throw Error();
  const activity = await response.json();
  state.value = {
    applications: [],
    booths: [],
    transactions: [],
    coupons: [],
    draws: [],
    invitations: [],
    ...activity,
  };
  connected.value = true;
}
function nextStep(destination: string) {
  page.value = destination;
  if (destination === "预约登记") track("register_start");
}
const authorization = () => ({
  Authorization: "Bearer " + (session.value?.token || ""),
});

const menus: any = {
  买家: ["概览", "预约登记", "我的券包", "交易确认", "中奖记录", "邀请同行"],
  展商: ["概览", "现场开单", "交易记录"],
};
const urlSearch = new URLSearchParams(location.search);
const inviteParam = urlSearch.get("invite");
const inviterId = ref(inviteParam ? Number(inviteParam) || -1 : null);
const inviteCode = ref((urlSearch.get("inviteCode") || "").toUpperCase());
const mpPhone = urlSearch.get("phone");
if (inviteParam && role.value === "买家") page.value = "好友邀请";
const leaderboard = ref<{name:string;total:number}[]>([]);
fetch(api + "/leaderboard").then(r=>r.json()).then(data=>{leaderboard.value=data}).catch(()=>{});
function receiptSelected(event:Event){
  const file=(event.target as HTMLInputElement).files?.[0];order.value.image="";
  if(!file || file.size>2097152){notice.value="请选择2MB以内的图片";return;}
  const reader=new FileReader();reader.onload=()=>{order.value.image=String(reader.result)};reader.readAsDataURL(file);
}
const inviteLink = computed(() => {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set("invite", String(buyer.value));
  return url.href;
});
const myApplication = computed(() =>
  state.value.applications.find((a: any) => a.user_id === buyer.value),
);
const inviteCount = computed(
  () =>
    state.value.coupons.filter(
      (c: any) => c.user_id === buyer.value && c.source_type === "invite",
    ).length,
);
async function shareInvite() {
  try {
    if (navigator.share)
      await navigator.share({
        title: "邀请你参加万有引力嘉年华",
        url: inviteLink.value,
      });
    else {
      await navigator.clipboard.writeText(inviteLink.value);
      track("share_copy");
      notice.value = "邀请链接已复制";
    }
  } catch (e: any) {
    if (e.name !== "AbortError") notice.value = "可选中下方链接复制";
  }
}
async function materialSelected(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    notice.value = "图片不能超过 2 MB";
    return;
  }
  const reader = new FileReader();
  reader.onload = () =>
    action(
      ["supplement","rejected"].includes(myApplication.value?.status) ? "supplement" : "material",
      { userId: buyer.value, image: reader.result },
      "材料已提交",
    );
  reader.readAsDataURL(file);
}
const registrationImage = ref(""),
  registrationFileName = ref(""),
  registerBusy = ref(false);
function selectRegistrationImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (
    file.size > 2 * 1024 * 1024 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  ) {
    notice.value = "请选择 2 MB 以内的 JPG、PNG 或 WebP 图片";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    registrationImage.value = String(reader.result);
    registrationFileName.value = file.name;
  };
  reader.readAsDataURL(file);
}
const connected = ref(false);
async function refresh() {
  try {
    if (!session.value) {
      await loadActivity();
      return;
    }
    const response = await fetch(api + "/state", {
      headers: authorization(),
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401) {
      session.value = null;
      localStorage.removeItem("carnival-session");
      return;
    }
    if (!response.ok) throw Error();
    state.value = await response.json();
    connected.value = true;
  } catch {
    connected.value = false;
  }
}
async function submitDeal() {
  if (dealBusy.value) return;
  dealBusy.value = true;
  try {
    const response = await fetch(api + "/buyer/deal", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authorization() },
      body: JSON.stringify({
        userId: buyer.value,
        dealCode: dealForm.value.dealCode.trim().toUpperCase(),
        amount: dealForm.value.amount,
        image: dealForm.value.image,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    notice.value = data.couponIssued
      ? "核验通过，成交券已发放"
      : data.verifyStatus === "不通过"
        ? data.reason || "核验未通过"
        : data.reason || "已提交成交资料";
    dealForm.value.image = "";
    await refresh();
  } catch (e: any) {
    notice.value = e.message || "提交失败";
  } finally {
    dealBusy.value = false;
  }
}
async function lookupDealCode() {
  const code = dealForm.value.dealCode.trim().toUpperCase();
  if (!code) return;
  try {
    const response = await fetch(api + "/lookup-deal-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealCode: code }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    notice.value = "展商：" + data.boothName;
  } catch (e: any) {
    notice.value = e.message;
  }
}
function dealReceiptSelected(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  dealForm.value.image = "";
  if (!file || file.size > 2097152) {
    notice.value = "请选择 2MB 以内的图片";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    dealForm.value.image = String(reader.result);
  };
  reader.readAsDataURL(file);
}
async function submitRegistration() {
  if (registerBusy.value) return;
  registerBusy.value = true;
  try {
    if (!session.value?.token) await mpAuth(form.value.phone, form.value.name);
    await action(
      "buyer/application",
      {
        userId: buyer.value,
        name: form.value.name,
        company: form.value.company,
        credential: form.value.credential,
        sector: form.value.sector,
        inviteCode: inviteCode.value || undefined,
        inviterId: inviterId.value ?? undefined,
      },
      "登记成功，请等待审核",
    );
    inviteCode.value = "";
    inviterId.value = null;
    history.replaceState({}, "", location.pathname);
    page.value = "我的券包";
  } catch (e: any) {
    notice.value = e.message || "登记失败";
  } finally {
    registerBusy.value = false;
  }
}
async function action(endpoint: string, body: any, message: string) {
  if (endpoint === "register" && registerBusy.value) return;
  if (endpoint === "register") registerBusy.value = true;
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
      data.company || data.reason || data.sample || (data.prize ? "抽奖结果：" + data.prize : message);
    if (endpoint === "register" || endpoint === "buyer/application") {
      if (endpoint === "register") {
        storeSession(data);
        buyer.value = data.id;
      }
      inviterId.value = null;
      if (registrationImage.value) {
        const uploaded = await fetch(api + "/material", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authorization() },
          body: JSON.stringify({
            userId: data.id,
            image: registrationImage.value,
          }),
        });
        if (!uploaded.ok)
          notice.value = "登记已保存，材料上传失败，请在券包重新上传";
        else {
          registrationImage.value = "";
          registrationFileName.value = "";
          notice.value = "登记及材料已提交，审核结果可在券包查看";
        }
      }
    }
    await refresh();
  } catch (e: any) {
    notice.value = e.message || "操作失败";
  } finally {
    if (endpoint === "register") registerBusy.value = false;
  }
}
function switchRole(r: string) {
  role.value = r;
  page.value = "概览";
  notice.value = "";
  session.value = null;
  localStorage.removeItem("carnival-session");
  if (r === "买家")
    loadActivity().catch(() => {
      connected.value = false;
    });
  loginForm.value.phone =
    r === "买家" ? "13800000002" : "13800000003";
}
const buyerIcons = [
  CircleDot,
  ClipboardList,
  Ticket,
  ArrowLeftRight,
  Gift,
  UsersRound,
];
const selectedPool = ref("qualification");
function openWheel(c: any) {
  selectedPool.value = c.type;
  page.value = "概览";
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
onMounted(async () => {
  if (role.value === "买家" && mpPhone && !session.value) {
    try {
      await mpAuth(mpPhone);
    } catch {
      /* 联调：需 API 开启 CARNIVAL_MP_DEV */
    }
  }
  refresh();
  track("landing");
  if (inviteParam) track("invite_open");
});
</script>
<template>
  <div
    class="login-cover"
    v-if="!session && !(role === '买家' && ['概览', '预约登记', '好友邀请'].includes(page))"
  >
    <section class="panel form">
      <h2>登录活动系统</h2>
      <label
        >工作空间<select
          :value="role"
          @change="switchRole(($event.target as HTMLSelectElement).value)"
        >
          <option>买家</option>
          <option>展商</option>
          
        </select></label
      ><label>手机号<input v-model="loginForm.phone" /></label
      ><label v-if="role !== '买家'"
        >密码<input
          type="password"
          v-model="loginForm.password"
          @keyup.enter="signIn"
      /></label>
      <p role="alert">{{ loginError }}</p>
      <button class="primary" @click="signIn">
        {{ role === "买家" ? "小程序免登（联调）" : "登录" }}
      </button>
      <button class="ghost" @click="page = '预约登记'">买家登记</button>
      <p v-if="role === '买家'">联调：API 需设 CARNIVAL_MP_DEV=1；正式环境由小程序传入 phone</p>
      <p v-else>本地测试密码 Carnival2027!</p>
    </section>
  </div>
  <div class="app" :class="{ 'buyer-view': role === '买家' }">
    <div class="eventbar" v-if="role === '买家'">
      <b><span>✳</span> 万有引力嘉年华</b
      ><select
        aria-label="切换工作空间"
        :value="role"
        @change="switchRole(($event.target as HTMLSelectElement).value)"
      >
        <option>买家</option>
        <option>展商</option>
        
      </select>
    </div>
    <aside v-if="role !== '买家'" class="sidebar">
      <div class="brand">
        <span class="brand-mark">✳</span>
        <div><strong>万有引力</strong><small>CARNIVAL 2027</small></div>
      </div>
      <div class="side-label">工作空间</div>
      <div class="roles">
        <button
          v-for="r in ['买家', '展商']"
          :class="{ selected: role === r }"
          @click="switchRole(r)"
        >
          {{ r }}
        </button>
      </div>
      <div class="side-label">功能导航</div>
      <nav>
        <button
          v-for="(item, i) in menus[role]"
          :class="{ active: page === item }"
          @click="page = item"
        >
          <span>{{ Number(i) + 1 }}</span>{{ item
          }}<b v-if="page === item">›</b>
        </button>
      </nav>
      <div class="side-footer">
        <span class="avatar">展</span>
        <div><strong>展会演示环境</strong><small>本地数据已连接</small></div>
        <span class="online"></span>
      </div>
    </aside>
    <main>
      <header v-if="role !== '买家'">
        <div>
          <div class="crumb">万有引力嘉年华 <span>/</span> {{ role }}</div>
          <h1>{{ page }}</h1>
        </div>
        <div class="header-right">
          <span class="pill"><i></i> 演示系统运行中</span
          ><span class="round">✳</span>
        </div>
      </header>
      <div v-if="notice" class="notice" @click="notice = ''">
        {{ notice }} <span>×</span>
      </div>
      <template v-if="page === '概览'">
        <PrizeWheel
          v-if="role === '买家'"
          :token="session?.token || ''"
          :connected="connected"
          @retry="refresh"
          :application="myApplication"
          :settings="state.settings || {}"
          :rates="state.rates || []"
          :draws="state.draws || []"
          :won="
            false
          "
          :arrived="myApplication?.status === 'approved'"
          @next="nextStep"
          :initial-pool="selectedPool"
          @wallet="page = '我的券包'"
          :api="api"
          :buyer="buyer"
          :coupons="state.coupons"
          :prizes="state.prizes"
          @updated="refresh"
        />
        <section v-else class="hero">
          <div>
            <div class="eyebrow">GUANGZHOU · 2027</div>
            <h2>每一次相遇，<br /><em>都有新的可能。</em></h2>
            <p>展会活动管理与双奖池抽奖平台</p>
            <button
              @click="
                page =
                  role === '买家'
                    ? '我的券包'
                    : role === '展商'
                      ? '现场开单'
                      : '资质审核'
              "
            >
              进入{{
                role === "买家"
                  ? "我的券包"
                  : role === "展商"
                    ? "现场开单"
                    : "审核工作台"
              }}
              <span>↗</span>
            </button>
          </div>
          <div class="orbit">
            <div class="wheel"><span>✳</span></div>
            <div class="orbit-tag">DOUBLE<br />REWARDS <b>↗</b></div>
          </div>
        </section>
        <template v-if="role !== '买家'">
          <div class="section-title">
            <div>
              <h3>活动概览</h3>
              <p>实时查看活动的关键数据</p>
            </div>
            <span>实时更新 · LIVE</span>
          </div>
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
          <div class="bottom">
            <div class="panel">
              <div class="panel-head">
                <div>
                  <h3>两张券，两次期待</h3>
                  <p>每张券都有对应的专属奖池</p>
                </div>
                <span>✳</span>
              </div>
              <div class="pool-row">
                <div class="pool-icon">✦</div>
                <div><b>资格券 · 常规奖池</b><small>现场签到后领取</small></div>
                <strong
                  >{{
                    state.prizes
                      .filter((p: any) => p.pool === "qualification")
                      .reduce((n: number, p: any) => n + p.remaining, 0)
                  }}
                  <small>份剩余</small></strong
                >
              </div>
              <div class="pool-row">
                <div class="pool-icon peach">✺</div>
                <div>
                  <b>成交券 · 成交奖池</b><small>买家确认交易后领取</small>
                </div>
                <strong
                  >{{
                    state.prizes
                      .filter((p: any) => p.pool === "transaction")
                      .reduce((n: number, p: any) => n + p.remaining, 0)
                  }}
                  <small>份剩余</small></strong
                >
              </div>
            </div>
            <div class="dark-card">
              <span>THE EVENT EXPERIENCE</span>
              <h3>好机会，<br />就在现场。</h3>
              <p>登记 · 签到 · 抽奖</p>
              <div>↗</div>
            </div>
          </div>
        </template>
      </template>
      <div v-else class="content">
        <div class="section-title">
          <div>
            <h3>{{ page }}</h3>
            <p v-if="role !== '买家'">活动数据与操作记录</p>
          </div>
          <button class="ghost" @click="refresh">↻ 刷新数据</button>
        </div>
        <section v-if="page === '好友邀请'" class="panel invitation-entry">
          <small>万有引力嘉年华 · 广州</small>
          <h2>好友邀你，一起逛展</h2>
          <p v-if="state.settings?.start">{{state.settings.start}} 至 {{state.settings.end}}</p>
          <template v-if="!session">
            <h3>审核通过，领 1 张资格券</h3>
            <p>你登记、审核通过后，你和好友各领 1 张券。到展馆签到后就能抽奖。每人最多领 3 张邀请奖励券。</p>
            <p v-if="state.prizes.some((p:any) => p.pool === 'qualification' && p.remaining > 0)">常规奖池 · {{state.prizes.filter((p:any) => p.pool === 'qualification' && p.remaining > 0).map((p:any) => p.name).join('、')}}</p>
            <button class="primary" @click="nextStep('预约登记')">接受邀请并登记</button>
          </template>
          <template v-else>
            <p>{{ inviterId === buyer ? '这是你自己的邀请链接，可以分享给尚未登记的同行。' : '你已登记，可在券包查看资质进度和已获资格券。' }}</p>
            <button class="primary" @click="page = inviterId === buyer ? '邀请同行' : '我的券包'">{{ inviterId === buyer ? '分享给同行' : '查看我的券包' }}</button>
          </template>
        </section>
        <div v-if="page === '预约登记'" class="panel form">
          <h3>登记参展，获取抽奖资格</h3>
          <p class="register-explainer">
            登记并提交资质 → 主办方审核 →
            本人到场签到后领券。邀请奖励也需好友审核通过后发放。
          </p>
          <p v-if="inviterId">通过同行邀请登记 · 审核通过后获得资格券</p>
          <label
            >展商邀约码（6 位，可选）<input
              v-model="inviteCode"
              placeholder="如 A3B9K2"
              maxlength="6"
          /></label>
          <label
            >姓名<input v-model="form.name" placeholder="请输入姓名" /></label
          ><label
            >企业名或门店名<input v-model="form.company" placeholder="请输入企业或门店名称" /></label><label
            >手机号<input
              v-model="form.phone"
              placeholder="请输入手机号" /></label
          ><label
            >所属板块<select v-model="form.sector">
              <option>专业美容院线</option>
              <option>养生大健康</option>
              <option>美甲美睫纹绣</option>
              <option>日化美妆</option>
              <option>供应链</option>
            </select></label
          ><label
            >资质凭证编号<input
              v-model="form.credential"
              placeholder="请输入凭证编号" /></label
          ><label class="upload-on-register"
            >资质材料图片<input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              @change="selectRegistrationImage"
            /><small>{{
              registrationFileName ||
              "可选择所属板块的资质图片，支持 JPG、PNG、WebP，最多 2 MB；也可登记后补交。"
            }}</small></label
          >
          <button
            class="primary"
            :disabled="registerBusy"
            @click="submitRegistration"
          >
            {{ registerBusy ? "正在提交…" : "提交登记与材料" }}
          </button>
        </div>
        <div v-if="false" class="select-buyer">
          当前演示买家
          <select v-model="buyer">
            <option v-for="a in state.applications" :value="a.user_id">
              {{ a.name }} · {{ a.phone }}
            </option>
          </select>
        </div>
        <InvitePage
          v-if="page === '邀请同行'"
          :link="inviteLink"
          :approved="myApplication?.status === 'approved'"
          :count="inviteCount"
          :invites="
            (state.invitations || []).filter((i: any) => i.inviter_id === buyer)
          "
          @share="shareInvite"
          @register="page = '预约登记'"
          @wallet="page = '我的券包'"
        />
        <section v-if="page === '邀请同行'" class="panel"><h3>邀约排行榜</h3><p v-if="!leaderboard.length">暂无成功邀约</p><p v-for="(item,index) in leaderboard" :key="index">{{index+1}} · {{item.name}} · {{item.total}} 人</p></section>
        <div v-if="page === '我的券包' && myApplication" class="panel">
          <h3>我的资质 · {{ label(myApplication.status) }}</h3>
          <p v-if="myApplication.status === 'approved'">
            个人资格码 CARNIVAL-{{ buyer }} · 到场出示此码核验
          </p>
          <p>{{ myApplication.review_note }}</p>
          <label
            v-if="
              myApplication.status === 'pending' ||
              ['supplement','rejected'].includes(myApplication.status)
            "
            >上传资质或补件图片（2 MB 以内）
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              @change="materialSelected"
          /></label>
        </div>
        <div v-if="page === '现场开单'" class="panel form">
          <h3>录入成交信息</h3>
          <label>开单展位<select v-model="order.boothId"><option v-for="b in state.booths" :value="b.id">{{b.name}} · 剩余 {{b.quota-b.used}}</option></select></label><p>企业专属码 {{state.booths.find((b:any)=>b.id===order.boothId)?.code}}</p>
          <label>成交凭证（须显示企业名称和实付金额）<input type="file" accept="image/jpeg,image/png,image/webp" @change="receiptSelected"></label>
          <label>买家手机号<input v-model="order.phone" /></label
          ><label
            >成交金额（元）<input
              v-model.number="order.amount"
              type="number"
              min="0" /></label
          ><button
            class="primary"
            @click="action('transaction', order, '已开单，等待买家确认')"
          >
            提交开单
          </button>
        </div>
        <div v-if="page === '交易确认' && role === '买家'" class="panel form">
          <h3>提交成交资料</h3>
          <p>填写 6 位成交展商码、单笔实付金额（≥500 元）并上传凭证，后台核验通过后发放成交券。</p>
          <label
            >成交展商码<input
              v-model="dealForm.dealCode"
              maxlength="6"
              placeholder="6 位字母数字"
          /></label>
          <button type="button" class="ghost" @click="lookupDealCode">查询展商名称</button>
          <label
            >成交金额（元）<input v-model.number="dealForm.amount" type="number" min="500"
          /></label>
          <label
            >交易凭证<input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              @change="dealReceiptSelected"
          /></label>
          <button class="primary" :disabled="dealBusy" @click="submitDeal">
            {{ dealBusy ? "提交中…" : "提交并核验" }}
          </button>
        </div>
        <div
          v-if="page === '交易记录' || (page === '交易确认' && role === '买家')"
          class="panel"
        >
          <div
            v-for="t in state.transactions.filter(
              (x: any) => page === '交易记录' || x.buyer_id == buyer,
            )"
            class="record"
          >
            <div>
              <b
                >{{ t.booth }} · ¥{{ t.amount }}
                <span class="tag">{{
                  t.verifyStatus || label(t.status)
                }}</span></b
              ><small
                >{{ t.name }} · {{ t.phone }} · 单号 {{ t.id
                }}{{ t.reason ? " · " + t.reason : "" }}</small
              ><button
                v-if="t.status === 'pending' && role !== '买家'"
                @click="
                  action('cancel', { id: t.id }, '开单已取消，配额已释放')
                "
              >
                取消开单
              </button>
            </div>
          </div>
          <p
            v-if="
              !state.transactions.filter(
                (x: any) => page === '交易记录' || x.buyer_id == buyer,
              ).length
            "
            class="empty"
          >
            暂无交易记录
          </p>
        </div>
        <div v-if="page === '我的券包'" class="panel wallet-panel">
          <div class="wallet-heading">
            <Ticket :size="22" />
            <div>
              <h3>我的抽奖券</h3>
              <p>资格券抽常规池 · 成交券抽专属池</p>
            </div>
            <strong
              >{{
                state.coupons.filter(
                  (c: any) => c.user_id === buyer && c.status === "available",
                ).length
              }}<small> 张可用</small></strong
            >
          </div>
          <div
            v-for="c in state.coupons.filter((x: any) => x.user_id == buyer)"
            class="record coupon-card"
            :class="{ spent: c.status !== 'available' }"
          >
            <div>
              <b
                >{{ label(c.type) }}
                <span class="tag">{{ label(c.status) }}</span></b
              ><small
                >{{ c.source_type === "invite" ? "同行邀请 · " : "" }}券编号 #{{
                  c.id
                }}
                ·
                {{
                  c.type === "qualification" ? "常规奖池" : "成交专属奖池"
                }}</small
              >
            </div>
            <button
              v-if="c.status === 'available'"
              class="primary"
              @click="openWheel(c)"
            >
              去转盘 ↗
            </button>
          </div>
          <p
            v-if="!state.coupons.filter((x: any) => x.user_id == buyer).length"
            class="empty"
          >
            还没有抽奖券，审核通过后按活动规则发放
          </p>
        </div>
        <div
          v-if="page === '中奖记录'"
          class="panel"
          :class="{ 'prize-records': role === '买家' }"
        >
          <div v-if="role === '买家'" class="wallet-heading">
            <Gift :size="22" />
            <div>
              <h3>我的开奖记录</h3>
              <p>中奖后出示记录，现场核验领取</p>
            </div>
          </div>
          <div
            v-for="d in state.draws.filter(
              (x: any) => x.user_id == buyer,
            )"
            class="record"
          >
            <div>
              <b
                >{{ d.prize || "未中奖" }}
                <span class="tag">{{
                  !d.prize ? "未中奖" : d.redeemed ? "已核销" : "待领奖"
                }}</span></b
              ><small>{{ d.name }} · 记录 #{{ d.id }}</small>
            </div>
          </div>
          <p v-if="!state.draws.length" class="empty">暂无抽奖记录</p>
        </div>
      </div>
      <nav v-if="role === '买家'" class="buyer-nav">
        <button
          v-for="(item, i) in menus['买家']"
          :aria-current="page === item ? 'page' : undefined"
          @click="page = item"
        >
          <component
            :is="buyerIcons[Number(i)]"
            :size="20"
            :stroke-width="1.65"
            aria-hidden="true"
          />{{ item === "概览" ? "抽奖" : item }}
        </button>
      </nav>
    </main>
  </div>
</template>
<style>
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: #f5f4ef;
  color: #172823;
  font-family: "DM Sans", "Microsoft YaHei", sans-serif;
  font-size: 14px;
}
button,
input,
select {
  font: inherit;
}
button {
  cursor: pointer;
}
.app {
  display: flex;
  min-height: 100vh;
}
.sidebar {
  width: 230px;
  flex: none;
  background: #fff;
  border-right: 1px solid #e8ebe5;
  padding: 30px 18px;
  display: flex;
  flex-direction: column;
}
.brand {
  display: flex;
  gap: 11px;
  align-items: center;
  margin: 0 8px 45px;
}
.brand-mark {
  background: #164d3c;
  color: #d7f27d;
  border-radius: 12px;
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  font-size: 27px;
}
.brand strong,
.brand small,
.side-footer strong,
.side-footer small {
  display: block;
}
.brand strong {
  font-size: 17px;
  letter-spacing: 1px;
}
.brand small {
  font-size: 9px;
  letter-spacing: 2px;
  color: #91a099;
  margin-top: 4px;
}
.side-label {
  font-size: 11px;
  color: #a5afa8;
  margin: 0 12px 13px;
  letter-spacing: 1px;
}
.roles {
  display: flex;
  background: #f3f5f1;
  padding: 4px;
  border-radius: 9px;
  margin-bottom: 35px;
}
.roles button {
  border: 0;
  background: none;
  color: #84928a;
  font-size: 11px;
  flex: 1;
  padding: 8px 1px;
}
.roles .selected {
  background: white;
  color: #174d3c;
  box-shadow: 0 1px 5px #dce3db;
  border-radius: 6px;
  font-weight: bold;
}
nav button {
  width: 100%;
  border: 0;
  background: none;
  color: #77867c;
  text-align: left;
  padding: 13px;
  border-radius: 9px;
  margin-bottom: 4px;
}
nav button span {
  font-size: 17px;
  margin-right: 13px;
}
nav button b {
  float: right;
}
nav .active {
  background: #e9f2e7;
  color: #1b5843;
  font-weight: bold;
}
.side-footer {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 9px;
  border-top: 1px solid #eff1ed;
  padding: 22px 4px 0;
}
.avatar {
  width: 33px;
  height: 33px;
  border-radius: 50%;
  background: #e8eecb;
  display: grid;
  place-items: center;
  color: #3e5d36;
}
.side-footer strong {
  font-size: 11px;
}
.side-footer small {
  font-size: 10px;
  color: #9aa9a0;
  margin-top: 4px;
}
.online,
.pill i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #67b781;
}
.online {
  margin-left: auto;
}
main {
  flex: 1;
  min-width: 0;
  padding: 30px 4% 60px;
  max-width: 1600px;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 28px;
}
.crumb {
  font-size: 12px;
  color: #99a69d;
}
.crumb span {
  padding: 0 8px;
}
h1 {
  font-size: 25px;
  margin: 9px 0 0;
}
.header-right {
  display: flex;
  gap: 15px;
  align-items: center;
}
.pill {
  background: white;
  border: 1px solid #e6ebe4;
  padding: 9px 13px;
  border-radius: 22px;
  color: #667d6d;
  font-size: 11px;
  display: flex;
  gap: 7px;
  align-items: center;
}
.round {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: #dde9dc;
  display: grid;
  place-items: center;
  font-size: 20px;
  color: #376d53;
}
.hero {
  height: 272px;
  background: #174d3c;
  border-radius: 17px;
  color: white;
  padding: 35px 42px;
  position: relative;
  overflow: hidden;
  display: flex;
  justify-content: space-between;
}
.eyebrow {
  font-size: 10px;
  letter-spacing: 2.5px;
  color: #b4cf9c;
}
.hero h2 {
  font-size: 30px;
  line-height: 1.35;
  margin: 15px 0 8px;
  font-weight: 600;
}
.hero h2 em {
  font-style: normal;
  color: #d4ef86;
}
.hero p {
  font-size: 12px;
  color: #b8d2bf;
}
.hero button,
.primary {
  background: #d5ed91;
  border: 0;
  border-radius: 8px;
  color: #204a35;
  padding: 11px 15px;
  font-weight: 700;
  margin-top: 12px;
}
.hero button span {
  margin-left: 25px;
}
.orbit {
  position: absolute;
  right: 8%;
  top: -60px;
  width: 390px;
  height: 390px;
  border: 1px solid #ffffff20;
  border-radius: 50%;
  display: grid;
  place-items: center;
}
.orbit:before {
  content: "";
  position: absolute;
  width: 300px;
  height: 300px;
  border: 1px solid #ffffff30;
  border-radius: 50%;
}
.wheel {
  width: 220px;
  height: 220px;
  border-radius: 50%;
  background: repeating-conic-gradient(#d2e78d 0deg 45deg, #9ac17a 45deg 90deg);
  border: 10px solid #ebf4bb;
  box-shadow: 0 12px 50px #0c342c;
  display: grid;
  place-items: center;
  transform: rotate(12deg);
}
.wheel span {
  width: 65px;
  height: 65px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #174d3c;
  color: #e2efa4;
  font-size: 43px;
}
.orbit-tag {
  position: absolute;
  right: -15px;
  bottom: 72px;
  background: #f4d2bd;
  color: #315343;
  padding: 12px;
  font-size: 10px;
  line-height: 1.3;
  font-weight: bold;
  letter-spacing: 1px;
  border-radius: 8px;
  transform: rotate(-8deg);
}
.orbit-tag b {
  font-size: 18px;
}
.section-title {
  display: flex;
  align-items: end;
  justify-content: space-between;
  margin: 30px 0 17px;
}
.section-title h3,
.panel h3 {
  font-size: 17px;
  margin: 0;
}
.section-title p,
.panel-head p {
  color: #a0aba2;
  font-size: 12px;
  margin: 7px 0 0;
}
.section-title > span {
  font-size: 10px;
  color: #8fa095;
  letter-spacing: 1px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}
.stats > div,
.panel {
  background: #fff;
  border: 1px solid #eaece6;
  border-radius: 12px;
  padding: 22px;
}
.stats span {
  color: #8a988f;
  font-size: 12px;
}
.stats strong {
  display: block;
  font-size: 29px;
  margin: 13px 0 7px;
}
.stats strong small {
  font-size: 12px;
  color: #acb7ae;
  font-weight: normal;
}
.stats p {
  color: #79a58a;
  font-size: 10px;
  margin: 0;
}
.bottom {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 14px;
  margin-top: 16px;
}
.panel-head {
  display: flex;
  justify-content: space-between;
}
.panel-head > span {
  font-size: 27px;
  color: #a8c893;
}
.pool-row {
  display: flex;
  align-items: center;
  gap: 13px;
  padding-top: 20px;
}
.pool-icon {
  width: 42px;
  height: 42px;
  background: #eff5e6;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: #619065;
  font-size: 24px;
}
.pool-icon.peach {
  background: #fcf0e8;
  color: #ce987c;
}
.pool-row div:nth-child(2) {
  flex: 1;
}
.pool-row b,
.pool-row small,
.record small {
  display: block;
}
.pool-row small,
.record small {
  font-size: 11px;
  color: #a1aea5;
  margin-top: 6px;
}
.pool-row strong {
  font-size: 16px;
}
.pool-row strong small {
  display: inline;
  font-weight: normal;
}
.dark-card {
  border-radius: 12px;
  background: #ddedb4;
  padding: 24px;
  color: #28503c;
}
.dark-card > span {
  font-size: 9px;
  letter-spacing: 1.5px;
}
.dark-card h3 {
  font-size: 23px;
  line-height: 1.3;
  margin: 20px 0 8px;
}
.dark-card p {
  font-size: 11px;
  color: #779375;
}
.dark-card div {
  text-align: right;
  font-size: 25px;
}
.notice {
  background: #e6f1df;
  padding: 13px 18px;
  border-radius: 8px;
  color: #285c41;
  margin-bottom: 15px;
}
.notice span {
  float: right;
}
.content {
  max-width: 1000px;
}
.record {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  padding: 16px 0;
  border-bottom: 1px solid #edf0eb;
}
.record:last-child {
  border: 0;
}
.record .primary {
  margin: 0;
}
.tag {
  font-size: 10px;
  color: #5c9472;
  background: #edf6e9;
  padding: 4px 8px;
  border-radius: 12px;
  margin-left: 8px;
}
.actions {
  display: flex;
  gap: 8px;
}
.actions button,
.ghost {
  background: #f2f5ee;
  border: 0;
  color: #537563;
  padding: 9px 13px;
  border-radius: 7px;
}
.form {
  max-width: 600px;
}
.form label {
  display: block;
  color: #6e7c73;
  margin-top: 20px;
  font-size: 12px;
}
.form input,
.form select,
.select-buyer select {
  display: block;
  width: 100%;
  margin-top: 7px;
  border: 1px solid #e1e8df;
  background: white;
  border-radius: 8px;
  padding: 12px;
  color: #253d30;
}
.form .primary {
  margin-top: 25px;
}
.select-buyer {
  color: #788a7d;
  margin-bottom: 15px;
}
.select-buyer select {
  width: 260px;
  display: inline-block;
  margin-left: 10px;
}
.empty {
  text-align: center;
  color: #9eaba0;
  padding: 35px;
}
@media (max-width: 800px) {
  .sidebar {
    width: 76px;
    padding: 20px 8px;
  }
  .brand {
    margin: 0 0 35px;
    justify-content: center;
  }
  .brand div,
  .side-label,
  .side-footer,
  nav button b {
    display: none;
  }
  .roles {
    flex-direction: column;
  }
  .roles button {
    font-size: 10px;
  }
  .sidebar nav button {
    font-size: 0;
    text-align: center;
  }
  .sidebar nav button span {
    font-size: 19px;
    margin: 0;
  }
  .stats {
    grid-template-columns: repeat(2, 1fr);
  }
  .bottom {
    grid-template-columns: 1fr;
  }
  .orbit {
    right: -210px;
    opacity: 0.55;
  }
  .hero {
    padding: 28px;
  }
  .hero h2 {
    font-size: 25px;
  }
  main {
    padding: 24px 16px;
  }
  .record {
    flex-wrap: wrap;
  }
}
.veil {
  position: fixed;
  inset: 0;
  z-index: 5;
  background: #102e26bb;
  display: grid;
  place-items: center;
}
.lottery {
  background: #faf9f2;
  border-radius: 22px;
  padding: 28px;
  text-align: center;
}
.disc-wrap {
  position: relative;
  margin: 30px auto 15px;
  width: 248px;
}
.disc-wrap i {
  position: absolute;
  z-index: 2;
  top: -17px;
  left: calc(50% - 12px);
  font: 26px sans-serif;
  color: #b34d21;
}
.disc {
  border: 6px solid #456849;
  border-radius: 50%;
  height: 248px;
  position: relative;
  transition: transform 2.3s cubic-bezier(0.12, 0.74, 0.12, 1);
}
.disc span {
  position: absolute;
  left: calc(50% - 50px);
  top: calc(50% - 10px);
  width: 100px;
  font-weight: bold;
  font-size: 12px;
}
.disc:after {
  content: "✳";
  position: absolute;
  inset: 40%;
  background: #194734;
  color: white;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 26px;
}
.buyer-view {
  display: block;
  min-height: 100dvh;
  background: #f8f3e7;
  color: #172f64;
}
.buyer-view main {
  margin: auto;
  max-width: 1160px;
  padding: 22px 30px 90px;
}
.eventbar {
  max-width: 1100px;
  margin: auto;
  border-bottom: 1px solid #cabfaa;
  padding: 15px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.eventbar b {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 16px;
}
.eventbar b span {
  background: #213d78;
  color: #fff6d9;
  border-radius: 50%;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  font-size: 24px;
}
.eventbar select {
  color: #293e65;
  background: transparent;
  border: 1px solid #c5bfae;
  border-radius: 20px;
  padding: 6px 10px;
}
.buyer-nav {
  display: flex;
  justify-content: center;
  gap: 12px;
  margin: 18px auto;
  width: fit-content;
}
.buyer-nav button {
  display: grid;
  justify-items: center;
  gap: 5px;
  white-space: nowrap;
  font-size: 12px;
  color: #626b78;
  padding: 8px 13px;
}
.buyer-nav button strong {
  font-size: 20px;
}
.buyer-nav [aria-current="page"] {
  color: #bc392e;
  background: #f2e1cf;
}
.buyer-view .content {
  margin: auto;
}
@media (max-width: 1160px) {
  .eventbar {
    margin: 0 20px;
  }
}
@media (max-width: 720px) {
  .eventbar {
    margin: 0 14px;
    padding: 9px 0;
  }
  .buyer-view main {
    padding: 12px 12px 82px;
  }
  .buyer-nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    width: 100%;
    margin: 0;
    gap: 0;
    z-index: 5;
    background: #fffaf0;
    border-top: 1px solid #d9ccba;
    padding: 3px 4px max(3px, env(safe-area-inset-bottom));
  }
  .buyer-nav button {
    margin: 0;
    padding: 5px 1px;
    flex: 1;
  }
  .buyer-view .content {
    padding: 0 4px;
  }
}
.login-cover {
  position: fixed;
  inset: 0;
  z-index: 10;
  background: #f6f1e9;
  display: grid;
  place-items: center;
}
.login-cover section {
  width: min(92vw, 420px);
}
.login-cover h2 {
  font-size: 22px;
}
.login-cover input,
.login-cover select {
  width: 100%;
}
</style>

