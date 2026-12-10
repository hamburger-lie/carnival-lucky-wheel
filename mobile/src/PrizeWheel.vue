<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from "vue";
const props = defineProps<{
  prizes: any[];
  coupons: any[];
  buyer: number;
  api: string;
  initialPool: string;
  connected: boolean;
  token: string;
  application?: any;
  settings: any;
  rates: any[];
  draws: any[];
  arrived: boolean;
  won: boolean;
}>();
const emit = defineEmits<{
  updated: [];
  wallet: [];
  retry: [];
  next: [page: string];
}>();
const pool = ref(props.initialPool),
  busy = ref(false),
  message = ref(""),
  rotor = ref<HTMLElement>(),
  rotation = ref(0);
const frozen = ref<any[]>([]);
const coupons = computed(() =>
  props.coupons.filter(
    (c) =>
      c.user_id === props.buyer &&
      c.type === pool.value &&
      c.status === "available",
  ),
);
const currentDate = () => new Date(Date.now()+8*3600000).toISOString();
const drawWindow = computed(() => {
  const now=currentDate(), day=now.slice(0,10), time=now.slice(11,16);
  if (day < props.settings.start || day > props.settings.end) return false;
  const list=props.settings.drawSchedules || [];
  return !list.length || list.some((s:any)=>s.date===day && time>=s.open && time<s.close);
});
const dailyAvailable = computed(() => props.draws.filter((d:any)=>String(d.created_at).slice(0,10)===currentDate().slice(0,10)).length < (props.settings.dailyLimit ?? 5));
const canDraw = computed(
  () =>
    props.token &&
    props.connected &&
    drawWindow.value &&
    dailyAvailable.value &&
    coupons.value.length > 0 &&
    props.application?.status === "approved" &&
    !(pool.value === "qualification" && props.won),
);
const nextLabel = computed(() => {
  if (props.token && !drawWindow.value) return "当前不在抽奖开放时段";
  if (props.token && !dailyAvailable.value) return "今日抽奖次数已用完";
  if (!props.token) return "登记并提交资质";
  if (!props.application) return "完成参展登记";
  if (props.application.status === "supplement") return "补交材料，继续审核";
  if (props.application.status !== "approved") return "查看审核进度";
  if (pool.value === "qualification" && props.won) return "查看我的中奖记录";
  if (canDraw.value) return props.settings.appearance?.drawLabel || "使用 1 张券抽奖";
  if (props.application?.status !== "approved")
    return "等待资质审核通过";
  return pool.value === "transaction"
    ? "提交成交资料，领取成交券"
    : props.settings.appearance?.drawLabel || "到馆后开抽";
});
function primaryAction() {
  if (props.token && (!drawWindow.value || !dailyAvailable.value)) return;
  if (canDraw.value) {
    roll(false);
    return;
  }
  emit(
    "next",
    !props.token || !props.application
      ? "预约登记"
      : props.application.status !== "approved"
        ? "我的券包"
        : pool.value === "qualification" && props.won
          ? "中奖记录"
          : pool.value === "transaction"
            ? "交易确认"
            : "我的券包",
  );
}
function saveCalendar(){
 const end=new Date(props.settings.end+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+1);
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Carnival//Exhibition//ZH','BEGIN:VEVENT','UID:'+crypto.randomUUID()+'@carnival.local','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),'DTSTART;VALUE=DATE:'+props.settings.start.replaceAll('-',''),'DTEND;VALUE=DATE:'+end.toISOString().slice(0,10).replaceAll('-',''),'SUMMARY:万有引力嘉年华参展','LOCATION:广州（详细场馆待主办方确认）','DESCRIPTION:提前登记并通过资质审核，到场签到后领取资格券。请以主办方最终通知为准。','END:VEVENT','END:VCALENDAR'];
 const folded:string[]=[];
 for(const line of lines){
   let segment='';
   for(const character of line){
     if(new TextEncoder().encode(segment+character).length>75){folded.push(segment);segment=' '}
     segment+=character
   }
   folded.push(segment)
 }
 const url=URL.createObjectURL(new Blob([folded.join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download='万有引力嘉年华展会日程.ics';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const sectors = computed(() => {
  if (busy.value || (message.value && frozen.value.length)) return frozen.value;
  const available = props.connected
    ? props.prizes
    : [{ id: -1, pool: pool.value, remaining: 1, name: "试转奖品" }];
  const entries = [
    ...available.filter((p) => p.pool === pool.value && p.remaining > 0),
    { id: null, name: "谢谢参与" },
  ];
  return Array.from(
    { length: entries.length * Math.ceil(8 / entries.length) },
    (_, i) => entries[i % entries.length],
  );
});
const colors = ["#ffefb5", "#fff9e2", "#ffd779", "#fff9e2"];
const paint = computed(
  () =>
    "conic-gradient(" +
    sectors.value
      .map(
        (_, i) =>
          colors[i % 4] +
          " " +
          (i * 360) / sectors.value.length +
          "deg " +
          ((i + 1) * 360) / sectors.value.length +
          "deg",
      )
      .join(",") +
    ")",
);
const needle = ref<HTMLElement>(),
  result = ref<{ trial: boolean; won: boolean; name: string } | null>(null);
let frame = 0,
  mounted = true;
onBeforeUnmount(() => {
  mounted = false;
  cancelAnimationFrame(frame);
});
const speed = 0.92;
function showAngle(angle: number, step: number, old: number) {
  if (rotor.value) rotor.value.style.transform = "rotate(" + angle + "deg)";
  if (Math.floor(angle / step) !== Math.floor(old / step)) {
    needle.value?.getAnimations().forEach((animation) => animation.cancel());
    needle.value?.animate(
      [
        { transform: "rotate(-17deg)" },
        { transform: "rotate(4deg)" },
        { transform: "rotate(0)" },
      ],
      { duration: 125 },
    );
  }
}
async function roll(trial: boolean) {
  if (busy.value || !rotor.value) return;
  const coupon = coupons.value[0];
  if (!trial && !canDraw.value) return;
  result.value = null;
  message.value = "";
  frozen.value = [...sectors.value];
  busy.value = true;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const start = rotation.value,
    started = performance.now();
  let angle = start;
  function drive(time: number) {
    const elapsed = Math.max(0, time - started);
    const next =
      start +
      (elapsed < 450
        ? (speed * elapsed * elapsed) / 900
        : speed * (elapsed - 225));
    showAngle(next, 360 / frozen.value.length, angle);
    angle = next;
    frame = requestAnimationFrame(drive);
  }
  if (!reduced) frame = requestAnimationFrame(drive);
  try {
    let index = Math.floor(Math.random() * frozen.value.length);
    if (!trial) {
      if (!window.isSecureContext || !navigator.geolocation)
        throw Error("请用 HTTPS 打开并授权定位后再抽奖");
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(
          resolve,
          () => reject(Error("未能获取位置，请到展馆内开阔处重试")),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
        ),
      );
      const { latitude, longitude, accuracy } = position.coords;
      const response = await fetch(props.api + "/draw", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + props.token,
        },
        body: JSON.stringify({
          userId: props.buyer,
          couponId: coupon.id,
          key: crypto.randomUUID(),
          latitude,
          longitude,
          accuracy,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.message);
      index = frozen.value.findIndex((p) => p.id === data.prize_id);
      if (index < 0) {
        index = 0;
        frozen.value[0] = { id: data.prize_id, name: data.prize };
      }
    }
    await new Promise((resolve) =>
      setTimeout(
        resolve,
        Math.max(0, (reduced ? 0 : 1150) - (performance.now() - started)),
      ),
    );
    if (!mounted) return;
    cancelAnimationFrame(frame);
    const step = 360 / frozen.value.length;
    const target = 360 - (index + 0.5) * step;
    const brakeStart = angle;
    const distance = 720 + ((target - (angle % 360) + 360) % 360);
    const duration = (3 * distance) / speed;
    if (!reduced)
      await new Promise<void>((resolve) => {
        const t0 = performance.now();
        function brake(now: number) {
          const t = Math.min(1, Math.max(0, (now - t0) / duration));
          const next = brakeStart + distance * (1 - (1 - t) ** 3);
          showAngle(next, step, angle);
          angle = next;
          if (t < 1) frame = requestAnimationFrame(brake);
          else resolve();
        }
        frame = requestAnimationFrame(brake);
      });
    rotation.value = target;
    rotor.value!.style.transform = "rotate(" + target + "deg)";
    const prize = frozen.value[index];
    message.value =
      (trial ? "试转结果 · " : "") + (prize.id ? prize.name : "谢谢参与");
    result.value = {
      trial,
      won: prize.id !== null,
      name: prize.id ? prize.name : "谢谢参与",
    };
  } catch (e: any) {
    message.value = e.message;
    rotation.value = angle % 360;
  } finally {
    cancelAnimationFrame(frame);
    busy.value = false;
    if (!trial) emit("updated");
  }
}
</script>
<template>
  <section class="poster" :class="{ rolling: busy }" :style="settings.appearance?.color ? {'--activity-accent': settings.appearance.color} : undefined">
    <div class="heading">
      <small>广州<span v-if="settings.start && settings.end"> · {{ settings.start }} 至 {{ settings.end }}</span></small>
      <h1 v-if="settings.appearance?.title">{{settings.appearance.title}}</h1>
      <h1 v-else>幸运<span>大转盘</span></h1>
      <img v-if="settings.appearance?.banner" class="activity-banner" :src="settings.appearance.banner" alt="" referrerpolicy="no-referrer">
      <p class="heading-note">审核通过 → 到馆定位 → 用券抽奖</p>
      <div class="featured-prizes">
        <div v-for="p in prizes.filter((p) => p.pool === pool)" :key="p.id">
          <img v-if="p.image" class="featured-image" :src="p.image" alt="" referrerpolicy="no-referrer">
          <div
            v-else-if="pool === 'qualification'"
            class="tablet-art"
            aria-hidden="true"
          >
            <i></i>
          </div>
          <div v-else class="gift-art" aria-hidden="true"><i></i></div>
          <b>{{ p.name }}</b
          ><small>剩余 {{ p.remaining }} 份</small>
        </div>
      </div>
    </div>
    <div class="machine" :class="{ running: busy }">
      <div class="stand"></div>
      <div class="rim">
        <i
          v-for="i in 28"
          :style="{ transform: 'rotate(' + (i * 360) / 28 + 'deg)' }"
        ></i>
        <div class="rotor" ref="rotor" :style="{ background: paint }">
          <div
            v-for="(p, i) in sectors"
            class="sector"
            :style="{
              transform:
                'rotate(' + ((i + 0.5) * 360) / sectors.length + 'deg)',
            }"
          >
            <div>
              <span v-if="p.id" class="prize-icon"
                ><i class="mini-prize"></i></span
              ><span v-else class="flower">✿</span><b>{{ p.name }}</b>
            </div>
          </div>
        </div>
        <button class="hub" :disabled="busy" @click="primaryAction">
          {{ busy ? "转动中" : canDraw ? "开抽" : "登记" }}
        </button>
      </div>
      <div class="needle" ref="needle"></div>
      <div v-if="result" class="reveal" role="status">
        <small>{{
          result.trial ? "试转结果" : result.won ? "恭喜中奖" : "抽奖结果"
        }}</small><strong>{{ result.name }}</strong
        ><span v-if="result.won && !result.trial">已存入中奖记录</span
        ><button aria-label="收起结果" @click="result = null">×</button>
        <button
          class="result-next"
          @click="
            result = null;
            emit('next', props.token ? '邀请同行' : '预约登记');
          "
        >
          {{ props.token ? "邀请同行领资格券" : "登记参展，解锁正式抽奖" }}
        </button>
        <div v-if="result.won" class="burst" aria-hidden="true">
          <i
            v-for="i in 18"
            :style="{
              '--angle': i * 20 + 'deg',
              '--length': 70 + (i % 4) * 22 + 'px',
              '--ink': ['#ffca43', '#ff5148', '#ffecb1'][i % 3],
            }"
          ></i>
        </div>
      </div>
    </div>
    <div class="ticket">
      <p v-if="token" class="participation-status">
        {{
          !token
            ? "先登记审核，展会期间到场抽奖"
            : application?.status === "approved"
              ? "资质已通过 · 到馆后授权定位即可抽奖"
              : application?.status === "supplement"
                ? "材料待补充，请查看审核意见"
                : "资质审核中，通过后生成资格码"
        }}
      </p>
      <div class="tabs">
        <button
          v-for="(name, id) in {
            qualification: '常规奖池',
            transaction: '成交奖池',
          }"
          :disabled="busy"
          :aria-pressed="pool === id"
          @click="
            pool = id;
            message = '';
            result = null;
          "
        >
          {{ name }}
        </button>
      </div>
      <div v-if="token || !connected" class="balance">
        <div>
          <small
            >{{ connected ? "当前可用" : "连接后查看"
            }}{{ pool === "qualification" ? "资格券" : "成交券" }}</small
          ><strong v-if="connected && token">{{ coupons.length }} <em>张</em></strong>
        </div>
        <button v-if="!connected" @click="emit('retry')">重新连接</button
        ><button v-else @click="emit('wallet')" :disabled="busy">
          我的券包 ↗
        </button>
      </div>
      <button class="pull" :disabled="busy" @click="primaryAction">
        {{ busy ? "开奖中…" : nextLabel }}
        <span>↗</span>
      </button>
      <button class="practice" :disabled="busy" @click="roll(true)">
        免费试转 · 体验动画，不发放奖品
      </button>
      <p v-if="(message && !result) || busy" class="feedback" role="status">
        {{ busy ? "正在开奖…" : message }}
      </p>
    </div>
    <details class="rules">
      <summary>奖品详情与参与规则</summary>
      <button class="calendar-link" @click="saveCalendar" :disabled="!settings.start||!settings.end">保存展会日程 ↓</button>
      <p>
        展会期间本人到场签到，每日领取 1 张资格券，三天最多 3
        张。邀请同行审核通过后双方各加 1 张，邀请奖励每人最多 3 张，到场后使用。
      </p>
      <p>
        现场单笔成交满 500
        元，由展商开单、买家确认后获得成交券。同一买家同一展位限计一次，每天最多抽
        5 次，余券展期内顺延。
      </p>
      <article v-for="p in prizes.filter((p) => p.pool === pool)" :key="p.id">
        <b>{{ p.name }}</b
        ><span>剩余 {{ p.remaining }} 份</span>
        <p>{{ p.description || "奖品具体配置待主办方补充" }}</p>
        <small v-if="pool === 'qualification'"
          >配置中奖率
          {{
            (
              (rates.find((r) => r.prize_id === p.id)?.basis_points || 0) /
              10000
            ).toFixed(4)
          }}%；售罄后该份额分给其他仍有库存的奖。</small
        >
      </article>
      <p>
        常规池按相对权重开奖，库存只限制份数。成交池每日在配置时段随机释放一份名额，释放后符合条件的下一次抽奖领取，需有可用库存。转盘格子面积不代表中奖概率。
      </p>
    </details>
  </section>
</template>
<style scoped>
.poster {
  position: relative;
  isolation: isolate;
  display: grid;
  align-items: center;
  grid-template-columns: minmax(250px, 0.88fr) minmax(330px, 1.12fr);
  grid-template-areas: "heading wheel" "ticket wheel";
  gap: 24px 36px;
  padding: 42px clamp(26px, 5vw, 78px) 45px;
  border: 1px solid #e6c7a3;
  border-radius: 10px;
  background:
    radial-gradient(ellipse at 80% 48%, #ffdc97, transparent 51%),
    linear-gradient(115deg, #fff2cb, #ffdfaf);
  overflow: hidden;
}
.poster:before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image: radial-gradient(#ae744b55 0.65px, transparent 0.9px);
  background-size: 4px 4px;
  opacity: 0.42;
}
.poster:after {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 8px;
  background: repeating-linear-gradient(
    125deg,
    #cf483c 0 12px,
    #fff4da 12px 24px,
    #294679 24px 36px,
    #fff4da 36px 48px
  );
}
.heading {
  grid-area: heading;
}
.heading small {
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.12em;
  color: #51546a;
}
.heading h1 {
  font:
    950 clamp(52px, 6vw, 89px)/1.04 "Microsoft YaHei",
    sans-serif;
  letter-spacing: -0.07em;
  color: #233d74;
  margin: 15px 0 0;
  transform: skew(-5deg);
  text-shadow:
    2px 3px #fff1cc,
    4px 5px #c5946d;
}
.heading h1 span {
  display: block;
  color: #c14836;
}
.machine {
  grid-area: wheel;
  position: relative;
  width: 100%;
  max-width: 465px;
  margin: 0 auto;
  padding: 0 0 11%;
}
.rim {
  position: relative;
  aspect-ratio: 1;
  border-radius: 50%;
  background: linear-gradient(135deg, #42658c, #203969 65%);
  border: 3px solid #1e3356;
  box-shadow:
    inset 0 0 0 3px #8095ad,
    0 8px 0 #192b50,
    0 15px 18px #73442444;
}
.rim i {
  position: absolute;
  inset: 1.5%;
}
.rim i:before {
  content: "";
  display: block;
  margin: auto;
  width: 2.7%;
  aspect-ratio: 1;
  background: #fff2b5;
  border-radius: 50%;
  box-shadow:
    0 1px 3px #714514,
    inset 1px 1px white;
}
.running i:nth-child(odd):before {
  animation: blink 0.22s alternate infinite;
}
@keyframes blink {
  to {
    background: #d59a52;
  }
}
.rotor {
  position: absolute;
  inset: 6%;
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid #132e5e;
}
.sector {
  position: absolute;
  inset: 0;
  text-align: center;
  padding-top: 5%;
  color: #4a2b29;
}
.sector b {
  display: block;
  font-size: clamp(10px, 1.05vw, 14px);
  max-width: 28%;
  margin: auto;
  line-height: 1.2;
}
.sector span {
  font-size: clamp(18px, 2vw, 29px);
  line-height: 1.15;
}
.flower {
  color: #854f40;
}
.prize-icon {
  color: #953c28;
}
.hub {
  position: absolute;
  inset: 37%;
  border-radius: 50%;
  border: 4px solid #fff0b7;
  outline: 2px solid #7e372d;
  box-shadow:
    0 5px 0 #793729,
    inset 0 0 0 2px #ff9b74;
  background: linear-gradient(145deg, #ec7055, #bd382b);
  font-weight: 900;
  font-size: clamp(17px, 2.2vw, 32px);
  color: white;
}
.needle {
  position: absolute;
  left: 46%;
  top: -3%;
  width: 8%;
  height: 14%;
  background: linear-gradient(90deg, #ed7159 50%, #a93332 50%);
  clip-path: polygon(0 12%, 30% 0, 70% 0, 100% 12%, 85% 48%, 50% 100%, 15% 48%);
}
.stand {
  position: absolute;
  bottom: 0;
  left: 22%;
  width: 56%;
  height: 25%;
  background: linear-gradient(90deg, #223b69, #507393, #1f365f);
  clip-path: polygon(
    22% 0,
    78% 0,
    88% 82%,
    100% 88%,
    100% 100%,
    0 100%,
    0 88%,
    12% 82%
  );
}
.ticket {
  grid-area: ticket;
  border: 1px solid #cfb99a;
  border-radius: 10px;
  background: #fffaf0;
  box-shadow: 3px 4px #cfb08a60;
  padding: 16px 20px;
  max-width: 390px;
  width: 100%;
  color: #253957;
}
.tabs {
  display: flex;
  border-bottom: 1px dashed #cbbda5;
  gap: 16px;
}
.ticket button {
  font-family: inherit;
}
.tabs button,
.balance button,
.practice {
  background: transparent;
  border: 0;
  color: #635d53;
  padding: 6px 0 10px;
}
.tabs [aria-pressed="true"] {
  color: #a4382c;
  font-weight: 800;
  border-bottom: 3px solid #c24f38;
}
.balance {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 12px 0;
}
.balance small {
  display: block;
  color: #68635a;
}
.balance strong {
  font-size: 32px;
  line-height: 1.2;
}
.balance em {
  font-size: 12px;
  font-style: normal;
}
.balance button {
  font-size: 12px;
}
.pull {
  width: 100%;
  text-align: center;
  color: white;
  background: #b84132;
  border: 1px solid #913024;
  border-radius: 7px;
  box-shadow: 0 3px #822d25;
  font-size: 16px;
  font-weight: bold;
  padding: 12px;
}
.pull span {
  float: right;
}
.practice {
  display: block;
  margin: 8px auto 0;
  font-size: 12px;
  padding: 4px;
}
.feedback {
  margin: 9px 0 0;
  font-weight: bold;
  text-align: center;
  color: #8b3629;
}
@media (max-width: 720px) {
  .poster {
    grid-template-columns: 1fr;
    grid-template-areas: "heading" "wheel" "ticket";
    gap: 13px;
    padding: 19px 14px 14px;
  }
  .heading {
    text-align: center;
  }
  .heading small {
    font-size: 10px;
  }
  .heading h1 {
    font-size: clamp(36px, 10vw, 52px);
    margin: 6px 0;
  }
  .heading h1 span {
    display: inline;
  }
  .machine {
    width: min(74vw, 33dvh, 310px);
    padding-bottom: 6%;
  }
  .ticket {
    margin: auto;
    padding: 9px 14px;
  }
  .balance {
    margin: 6px 0;
  }
  .balance > div {
    display: flex;
    align-items: baseline;
    gap: 7px;
  }
  .balance strong {
    font-size: 22px;
  }
  .pull {
    padding: 10px;
  }
  .tabs {
    justify-content: center;
  }
  .tabs button {
    padding: 5px 4px;
  }
  .practice {
    margin-top: 5px;
  }
  .heading h1 {
    line-height: 1.2;
  }
}

.poster {
  background:
    radial-gradient(ellipse at 76% 46%, #ffb861 0%, transparent 47%),
    linear-gradient(120deg, #fff1ce, #ffd09d);
}
.heading h1 span {
  color: #d93829;
}
.rim {
  background: linear-gradient(145deg, #e85037, #ab201e 65%);
  border-color: #902b24;
  box-shadow:
    inset 0 0 0 3px #ff9b65,
    0 8px #7d2623,
    0 15px 25px #873c2540;
}
.stand {
  background: linear-gradient(90deg, #a32b25, #ed6951, #982c25);
}
.rim i:before {
  box-shadow:
    0 0 6px #ffd47b,
    inset 1px 1px white;
}
.running i:nth-child(odd):before {
  animation: none;
}
.rolling .rim i:before {
  animation: chase 0.86s ease-in-out infinite alternate;
}
.rolling .rim i:nth-child(3n):before {
  animation-delay: -0.3s;
}
.rolling .rim i:nth-child(3n + 1):before {
  animation-delay: -0.58s;
}
@keyframes chase {
  to {
    background: #ffd782;
    box-shadow: 0 0 11px 2px #ffde87;
  }
}
.needle {
  transform-origin: 50% 12%;
  background: linear-gradient(90deg, #523034 50%, #8b4538 50%);
}
.hub {
  background: radial-gradient(at 40% 20%, #ff8a4c, #db3724 65%);
  animation: invite 2.45s ease-in-out infinite;
}
.hub:active,
.pull:active {
  translate: 0 3px;
}
.hub:disabled {
  animation: none;
}
.pull {
  position: relative;
  overflow: hidden;
  background: linear-gradient(110deg, #de3a26, #ee552e);
  box-shadow: 0 3px #a42e22;
}
.pull:not(:disabled):after {
  content: "";
  position: absolute;
  inset: -40% auto -40% -40%;
  width: 25%;
  transform: skewX(-24deg);
  background: linear-gradient(90deg, transparent, #fff8, transparent);
  animation: sheen 3.6s ease-in-out infinite;
}
@keyframes sheen {
  0%,
  60% {
    left: -40%;
  }
  92%,
  100% {
    left: 120%;
  }
}
@keyframes invite {
  0%,
  65%,
  100% {
    scale: 1;
  }
  78% {
    scale: 1.07;
  }
  90% {
    scale: 0.99;
  }
}
.reveal {
  position: absolute;
  z-index: 3;
  top: 60%;
  left: 50%;
  width: max-content;
  min-width: 58%;
  max-width: 94%;
  padding: 13px 27px;
  text-align: center;
  border: 2px solid #f8c567;
  border-radius: 12px;
  background: linear-gradient(#fff5d9, #ffe9bc);
  box-shadow:
    0 5px 0 #983728,
    0 12px 30px #4d1a2040;
  color: #83281f;
  transform: translateX(-50%);
  animation: unpack 0.46s cubic-bezier(0.21, 0.85, 0.34, 1.16);
}
.reveal small,
.reveal strong,
.reveal span {
  display: block;
}
.reveal small {
  font-size: 11px;
  letter-spacing: 0.12em;
}
.reveal strong {
  font-size: clamp(18px, 2.4vw, 32px);
  margin: 2px 0;
}
.reveal span {
  font-size: 12px;
}
.reveal button {
  position: absolute;
  top: 0;
  right: 2px;
  background: transparent;
  border: 0;
  padding: 4px 8px;
  color: #8d5a44;
  font-size: 18px;
}
.burst {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.burst i {
  position: absolute;
  top: 10%;
  left: 50%;
  width: 5px;
  height: 9px;
  background: var(--ink);
  opacity: 0;
  animation: spray 0.85s ease-out both;
}
@keyframes spray {
  0% {
    opacity: 0;
    transform: rotate(var(--angle)) translateY(-12px);
  }
  15% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: rotate(var(--angle)) translateY(calc(-1 * var(--length)))
      rotate(150deg);
  }
}
@keyframes unpack {
  from {
    opacity: 0;
    transform: translate(-50%, 12px) scale(0.75);
  }
}
@media (prefers-reduced-motion: reduce) {
  .poster *,
  .poster *:before,
  .poster *:after {
    animation: none !important;
  }
}
</style>
