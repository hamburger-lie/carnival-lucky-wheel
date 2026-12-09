<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import echarts from "@/plugins/echarts";

const props = defineProps<{ state: any }>();
const dates = ref<string[]>([]);
const trendElement = ref<HTMLElement>();
const statusElement = ref<HTMLElement>();
const poolElement = ref<HTMLElement>();
const charts: ReturnType<typeof echarts.init>[] = [];
let observer: ResizeObserver | undefined;

const dateOf = (value: unknown) => String(value || "").slice(0, 10);
const within = (value: unknown) => {
  const day = dateOf(value);
  return !dates.value?.length || (!!day && day >= dates.value[0] && day <= dates.value[1]);
};
const applicants = computed(() => props.state.applications.filter((a: any) => within(a.created_at)));
const draws = computed(() => props.state.draws.filter((d: any) => within(d.created_at)));
const approved = computed(() => {
  const passed = props.state.applications.filter((a: any) => a.status === "approved");
  if (!dates.value?.length) return passed.length;
  const approvedIds = new Set((props.state.history || []).filter((h: any) => h.decision === "approved" && within(h.created)).map((h: any) => h.application_id));
  return passed.filter((a: any) => approvedIds.has(a.id)).length;
});
function currentProof(item: any) {
  return (props.state.evidence || []).find((row: any) => row.transaction_id === item.id && Number(row.current) === 1);
}
function dealPassed(item: any) {
  const proof = currentProof(item);
  if (proof) return !String(proof.reason || "").trim();
  return item.status === "confirmed";
}
const verifiedDeals = computed(() => props.state.transactions.filter((item: any) => dealPassed(item) && within(currentProof(item) ? item.created_at : item.confirmed_at || item.created_at)));
const poolRows = computed(() => {
  const coupons = new Map<number, any>(props.state.coupons.map((c: any) => [c.id, c]));
  return [{ type: "qualification", name: "专业买家池" }, { type: "transaction", name: "展商成交池" }].map(pool => {
    const rows = draws.value.filter((d: any) => coupons.get(d.coupon_id)?.type === pool.type);
    return { ...pool, total: rows.length, wins: rows.filter((d: any) => d.prize_id != null).length };
  });
});
const cards = computed(() => [
  { label: "报名数", value: applicants.value.length, description: "提交报名的人数", color: "green" },
  { label: "审核通过数", value: approved.value, description: "审核状态为通过", color: "mint" },
  { label: "抽奖次数", value: draws.value.length, description: "两奖池累计消耗", color: "blue" },
  { label: "成交笔数", value: verifiedDeals.value.length, description: "核验通过的记录", color: "orange" },
  { label: "中奖数", value: poolRows.value.reduce((sum, pool) => sum + pool.wins, 0), description: poolRows.value.map(pool => pool.name + " " + pool.wins).join(" · "), color: "red" },
]);
const statuses = computed(() => {
  const labels = [{ key: "pending", name: "待审核", color: "#e6a35b" }, { key: "approved", name: "已通过", color: "#246850" }, { key: "supplement", name: "待补件", color: "#7294a1" }, { key: "rejected", name: "已驳回", color: "#ca7161" }];
  return labels.map(item => ({ ...item, value: applicants.value.filter((a: any) => a.status === item.key).length }));
});
const trend = computed(() => {
  const records = [
    ...applicants.value.map((a: any) => ({ date: dateOf(a.created_at), kind: 0 })),
    ...draws.value.map((d: any) => ({ date: dateOf(d.created_at), kind: 1 })),
    ...verifiedDeals.value.map((t: any) => ({ date: dateOf(t.created_at), kind: 2 })),
  ].filter(row => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(row.date));
  const grouped = new Map<string, number[]>();
  for (const row of records) {
    const values = grouped.get(row.date) || [0, 0, 0];
    values[row.kind]++;
    grouped.set(row.date, values);
  }
  const keys = [...grouped.keys()].sort();
  return { keys, values: keys.map(key => grouped.get(key)!) };
});

function renderCharts() {
  if (charts.length !== 3) return;
  const motion = {
    animation: true,
    animationDuration: 900,
    animationEasing: "cubicOut",
    animationDurationUpdate: 650,
    animationEasingUpdate: "cubicInOut",
  };
  const tooltip = { trigger: "axis", backgroundColor: "#fff", borderColor: "#dfe9e2", textStyle: { color: "#263d33" } };
  charts[0].setOption({
    ...motion,
    color: ["#286d54", "#8fbfb2", "#dc9b5b"],
    tooltip,
    legend: { top: 0, right: 0, icon: "circle", itemWidth: 8, textStyle: { color: "#647a6d", fontSize: 13 } },
    grid: { left: 34, right: 15, top: 48, bottom: 30 },
    xAxis: { type: "category", data: trend.value.keys, axisTick: { show: false }, axisLine: { lineStyle: { color: "#e3ebe5" } }, axisLabel: { color: "#718579", fontSize: 12, hideOverlap: true } },
    yAxis: { type: "value", minInterval: 1, axisLabel: { color: "#718579", fontSize: 12 }, splitLine: { lineStyle: { color: "#eef2ef", type: "dashed" } } },
    series: ["报名", "抽奖", "成交"].map((name, index) => ({ name, type: "line", smooth: false, symbol: "circle", symbolSize: 7, data: trend.value.values.map(row => row[index]), lineStyle: { width: 2.5 }, areaStyle: index === 0 ? { opacity: 0.08 } : undefined })),
  }, true);
  charts[1].setOption({
    ...motion,
    tooltip: { trigger: "item", formatter: "{b}：{c} 人" },
    color: statuses.value.map(s => s.color),
    series: [{ type: "pie", radius: ["68%", "88%"], center: ["50%", "50%"], avoidLabelOverlap: false, label: { show: false }, itemStyle: { borderColor: "#fff", borderWidth: 3 }, data: statuses.value.map(s => ({ name: s.name, value: s.value })) }],
  }, true);
  charts[2].setOption({
    ...motion,
    color: ["#276c53", "#d69a5e"], tooltip,
    legend: { top: 0, right: 0, icon: "circle", itemWidth: 8, textStyle: { color: "#647a6d", fontSize: 13 } },
    grid: { left: 100, right: 35, top: 45, bottom: 25 },
    xAxis: { type: "value", minInterval: 1, axisLabel: { color: "#718579", fontSize: 12 }, splitLine: { lineStyle: { color: "#eef2ef", type: "dashed" } } },
    yAxis: { type: "category", data: poolRows.value.map(p => p.name), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: "#596e62", fontSize: 13 } },
    series: [{ name: "抽奖次数", type: "bar", barWidth: 12, barGap: "35%", itemStyle: { borderRadius: [0, 4, 4, 0] }, data: poolRows.value.map(p => p.total) }, { name: "中奖数", type: "bar", barWidth: 12, itemStyle: { borderRadius: [0, 4, 4, 0] }, data: poolRows.value.map(p => p.wins) }],
  }, true);
}
watch([() => props.state, dates], renderCharts, { deep: true });
onMounted(() => {
  for (const element of [trendElement.value, statusElement.value, poolElement.value]) if (element) charts.push(echarts.init(element));
  observer = new ResizeObserver(() => charts.forEach(chart => chart.resize()));
  for (const element of [trendElement.value, statusElement.value, poolElement.value]) if (element) observer.observe(element);
  renderCharts();
});
onBeforeUnmount(() => { observer?.disconnect(); charts.forEach(chart => chart.dispose()); });
</script>

<template>
  <div class="dashboard">
    <div class="dash-top">
      
      <el-date-picker class="dashboard-date-picker" style="width: 340px; max-width: 100%; flex: none" v-model="dates" type="daterange" value-format="YYYY-MM-DD" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" />
    </div>
    <div class="metric-grid">
      <article
        v-for="(card, index) in cards"
        :key="card.label"
        :class="['metric', card.color, 'carnival-rise', `delay-${Math.min(index + 1, 5)}`]"
      >
        <div class="metric-label"><span>{{ card.label }}</span><i /></div>
        <strong>{{ card.value.toLocaleString() }}</strong><small>{{ card.description }}</small>
      </article>
    </div>
    <div class="dash-grid">
      <section class="dash-card trend-card">
        <header><div><h3>活动趋势</h3><p>按发生日期统计，仅显示有记录的日期</p></div><span class="dash-tag">{{ dates?.length ? '所选日期' : '全部日期' }}</span></header>
        <div v-if="!trend.keys.length" class="chart-empty">暂无数据</div>
        <div v-show="trend.keys.length" ref="trendElement" class="chart trend-chart" role="img" aria-label="报名、抽奖和成交的每日趋势图" />
      </section>
      <section class="dash-card status-card">
        <header><div><h3>报名审核状态</h3><p>所选时期报名人员的当前状态</p></div></header>
        <div class="status-content">
          <div class="donut-wrap"><div ref="statusElement" class="chart donut-chart" role="img" aria-label="报名审核状态分布图"/><div class="donut-center"><strong>{{ applicants.length }}</strong><span>报名人数</span></div></div>
          <div class="status-legend"><div v-for="item in statuses" :key="item.key"><span><i :style="{background:item.color}"/>{{item.name}}</span><b>{{item.value}}</b></div></div>
        </div>
      </section>
      <section class="dash-card pool-card">
        <header><div><h3>奖池表现</h3><p>两类奖池的抽奖和中奖情况</p></div></header>
        <div ref="poolElement" class="chart pool-chart" role="img" aria-label="两个奖池的抽奖次数和中奖数量条形图" />
      </section>
      <section class="dash-card table-card">
        <header><div><h3>奖池明细</h3><p>按所选日期汇总</p></div></header>
        <table><thead><tr><th>奖池</th><th>抽奖次数</th><th>中奖数</th></tr></thead><tbody><tr v-for="row in poolRows" :key="row.type"><td><span class="pool-dot" />{{row.name}}</td><td>{{row.total}}</td><td>{{row.wins}}</td></tr></tbody></table>
      </section>
    </div>
    <p class="dash-foot">报名按首次提交日期，通过数按审核时间，抽奖和中奖按抽奖日期。成交计入核验通过的记录：有凭证时按提交日期，早期已发放记录按确认日期。缺少审核时间的通过记录只在查看全部日期时计入。</p>
  </div>
</template>

<style scoped lang="scss">
@import "./carnival-motion.scss";
.dashboard{color:#233a30}.dash-top{display:flex;align-items:center;justify-content:flex-end;gap:20px;margin:0 0 22px}.dash-top :deep(.el-date-editor){width:330px;max-width:100%;flex-shrink:0}.dash-kicker{font-size:10px;font-weight:800;letter-spacing:.17em;color:#7d9c8b}.dash-top p,.dash-card header p{margin:5px 0 0;color:#708478;font-size:13px}.metric-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-bottom:16px}.metric{position:relative;overflow:hidden;background:white;border:1px solid #e2ebe4;border-radius:12px;padding:17px 18px 16px;min-width:0}.metric:after{content:"";position:absolute;width:75px;height:75px;border-radius:50%;right:-25px;bottom:-32px;background:var(--wash)}.metric.green{--accent:#286d54;--wash:#eaf4ed}.metric.mint{--accent:#5c9981;--wash:#edf7f0}.metric.blue{--accent:#688d9e;--wash:#edf4f6}.metric.orange{--accent:#c58b4f;--wash:#fdf3e7}.metric.red{--accent:#be7566;--wash:#fcf0ed}.metric-label{display:flex;justify-content:space-between;color:#5c7164;font-size:15px}.metric-label i{width:8px;height:8px;border-radius:50%;background:var(--accent)}.metric strong{display:block;font-size:32px;font-weight:700;line-height:1.2;letter-spacing:-.04em;margin:13px 0 6px;color:#203b2e}.metric small{font-size:13px;color:#718579}.dash-grid{display:grid;grid-template-columns:1.6fr 1fr;gap:16px}.dash-card{background:#fff;border:1px solid #e2ebe4;border-radius:12px;padding:21px 22px;min-width:0}.dash-card header{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin:0}.dash-card h3{font-size:17px;margin:0;color:#253d31}.dash-tag{white-space:nowrap;font-size:11px;background:#f0f6f1;color:#628370;border-radius:5px;padding:5px 8px}.chart{width:100%}.trend-chart{height:270px;margin-top:18px}.chart-empty{height:270px;display:grid;place-items:center;color:#9aaba0;font-size:13px}.status-content{display:flex;align-items:center;justify-content:center;gap:22px;padding:24px 0}.donut-wrap{position:relative;width:170px;min-width:130px}.donut-chart{height:170px}.donut-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none}.donut-center strong{font-size:28px;line-height:1.2}.donut-center span{font-size:11px;color:#96a69c}.status-legend{flex:1;max-width:190px}.status-legend div{display:flex;justify-content:space-between;gap:12px;padding:9px 0;font-size:14px;color:#64796c;border-bottom:1px solid #f0f3f1}.status-legend div:last-child{border:0}.status-legend i,.pool-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px}.status-legend b{color:#334e3e}.pool-chart{height:180px;margin-top:12px}.table-card table{width:100%;border-collapse:collapse;margin-top:22px;font-size:14px;text-align:left}.table-card th{font-weight:400;color:#9ba9a0;padding:10px 0;border-bottom:1px solid #e9efeb}.table-card td{padding:17px 0;color:#4e6557;border-bottom:1px solid #f0f3f1}.table-card td:not(:first-child),.table-card th:not(:first-child){text-align:right}.pool-dot{background:#76a48c}.dash-foot{font-size:11px;color:#a1aea6;margin:15px 0 0}@media(max-width:1100px){.metric-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.dash-grid{grid-template-columns:1fr 1fr}.trend-card{grid-column:1/-1}}@media(max-width:650px){.dash-top{align-items:flex-start;flex-direction:column}.metric-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dash-grid{grid-template-columns:1fr}.trend-card{grid-column:auto}.status-content{gap:10px}.donut-wrap{width:135px}.donut-chart{height:135px}}
</style>

