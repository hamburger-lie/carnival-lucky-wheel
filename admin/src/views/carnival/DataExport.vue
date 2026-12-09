<script setup lang="ts">
import { computed, ref } from "vue";
import {
  TRANSACTION_CSV_EXTRA_HEADERS,
  transactionExportExtras,
  verificationStatus,
} from "./transaction-verify-utils";

const props = defineProps<{ state: any }>();

const reviewTabs: Record<string, string> = {
  pending: "待审核",
  supplement: "待补件",
  approved: "已通过",
  rejected: "已驳回",
};

const exportStatus = ref("");
const exportDates = ref<string[]>([]);
const reviewSearch = ref("");
const reviewDates = ref<string[]>([]);
const transactionSearch = ref("");
const transactionDates = ref<string[]>([]);
const verifyFilter = ref("");

const exportTypes = [
  {
    title: "报名名单",
    table: "applications",
    fields:
      "name:姓名,company:企业或门店,phone:手机号,created_at:首次提交,latest_submission:最近提交,status:审核状态,reviewer:审核人,reviewed_at:审核时间",
    module: "报名",
    hint: "支持按审核状态、报名时间与关键词筛选",
  },
  {
    title: "审核结果",
    table: "applications",
    fields:
      "name:姓名,company:企业或门店,phone:手机号,status:审核状态,review_note:审核意见,reviewer:审核人,reviewed_at:审核时间",
    module: "报名",
    hint: "导出审核意见与审核人记录",
  },
  {
    title: "抽奖记录",
    table: "draws",
    fields: "id:记录号,name:姓名,created_at:抽奖时间,prize:奖品,pool:奖池",
    module: "抽奖",
    hint: "可按抽奖日期范围筛选",
  },
  {
    title: "中奖记录",
    table: "draws",
    fields: "id:记录号,name:姓名,created_at:中奖时间,prize:奖品,pool:奖池",
    module: "抽奖",
    hint: "仅包含已中奖记录，可按日期筛选",
  },
  {
    title: "成交记录",
    table: "transactions",
    fields: "booth:展商,phone:买家手机号,amount:交易金额,created_at:时间,grant:发放结果",
    module: "成交",
    hint: "含 AI 解析（OCR）与核验结论，可按展商与时间筛选",
  },
  {
    title: "展商额度使用情况",
    table: "booths",
    fields:
      "name:企业名称,booth_number:展位号,area:展位面积,contact_phone:联系人手机号,inviteCode:邀约码6位,dealCode:成交码6位,code:旧版长码,quota:可发放次数,used:已发放次数,remaining:剩余额度",
    module: "展商",
    hint: "当前额度与已发放次数快照",
  },
];

function label(s: string) {
  const map: Record<string, string> = {
    pending: "待审核",
    approved: "已通过",
    rejected: "已驳回",
    supplement: "待补件",
    confirmed: "已确认",
    cancelled: "已取消",
  };
  return map[s] || s;
}

function latestReview(id: number) {
  return (props.state?.history || []).find(
    (item: any) => item.application_id === id,
  );
}

function drawPool(row: any) {
  const coupon = (props.state?.coupons || []).find(
    (item: any) => item.id === row.coupon_id,
  );
  return coupon?.type === "transaction"
    ? "展商成交池"
    : coupon?.type === "qualification"
      ? "专业买家池"
      : "";
}

function matchesApplicant(a: any, query: string) {
  const term = query.trim();
  if (!term) return true;
  if (/^CARNIVAL-/i.test(term))
    return term.toUpperCase() === "CARNIVAL-" + a.user_id;
  return [a.name, a.company, a.phone, a.credential_number].some(value =>
    String(value || "").includes(term),
  );
}

function submittedInRange(row: any) {
  if (!reviewDates.value?.length) return true;
  return [row.created_at, row.latest_submission].some(value => {
    const day = String(value || "").slice(0, 10);
    return day >= reviewDates.value[0] && day <= reviewDates.value[1];
  });
}

const filteredTransactions = computed(() =>
  (props.state?.transactions || []).filter(
    (t: any) =>
      String(t.booth).includes(transactionSearch.value.trim()) &&
      (!transactionDates.value?.length ||
        (String(t.created_at).slice(0, 10) >= transactionDates.value[0] &&
          String(t.created_at).slice(0, 10) <= transactionDates.value[1])) &&
      (!verifyFilter.value ||
        verificationStatus(t, props.state?.evidence || []) === verifyFilter.value),
  ),
);

function exportValue(row: any, key: string, table: string) {
  if (key === "reviewer") return latestReview(row.id)?.reviewer || "";
  if (key === "reviewed_at") return latestReview(row.id)?.created || "";
  if (key === "pool") return drawPool(row);
  if (key === "remaining")
    return Math.max(0, Number(row.quota || 0) - Number(row.used || 0));
  if (key === "grant") return row.status === "confirmed" ? "已发放" : "未发放";
  if (key === "status" && table === "applications")
    return reviewTabs[row.status] || label(row.status);
  if (key === "status") return label(row[key]);
  return row[key];
}

function downloadCsv(filename: string, rows: string[][]) {
  const blob = new Blob(
  [
    "\ufeff",
    rows
      .map(r =>
        r
          .map(
            x =>
              '"' +
              String(x ?? "")
                .replace(/^(?=\s*[=+@-])/, "'")
                .replaceAll('"', '""') +
              '"',
          )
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

function exportTable(item: (typeof exportTypes)[number]) {
  const columns = item.fields.split(",").map(field => field.split(":"));
  const rows = props.state[item.table].filter((r: any) => {
    if (item.title === "中奖记录" && !r.prize_id) return false;
    if (
      item.table === "applications" &&
      exportStatus.value &&
      r.status !== exportStatus.value
    )
      return false;
    if (
      item.table === "draws" &&
      exportDates.value?.length &&
      (String(r.created_at).slice(0, 10) < exportDates.value[0] ||
        String(r.created_at).slice(0, 10) > exportDates.value[1])
    )
      return false;
    if (item.table === "transactions")
      return filteredTransactions.value.includes(r);
    if (item.table === "applications")
      return matchesApplicant(r, reviewSearch.value) && submittedInRange(r);
    return true;
  });
  const headers = columns.map(c => c[1]);
  if (item.table === "transactions")
    headers.push(...TRANSACTION_CSV_EXTRA_HEADERS);
  downloadCsv(item.title + ".csv", [
    headers,
    ...rows.map((r: any) => {
      const cells = columns.map(([key]) => exportValue(r, key, item.table));
      if (item.table === "transactions") {
        cells.push(
          ...transactionExportExtras(r, props.state.evidence || []),
        );
      }
      return cells;
    }),
  ]);
}

const grouped = computed(() => {
  const order = ["报名", "抽奖", "成交", "展商"];
  return order.map(module => ({
    module,
    items: exportTypes.filter(item => item.module === module),
  }));
});
</script>

<template>
  <div class="data-export">
    <section class="hero">
      <div class="hero-intro">
        <span class="hero-icon">导</span>
        <div>
          <h3>数据导出</h3>
          <p>各业务模块数据支持按条件筛选后导出 CSV，可在 Excel 中继续处理。</p>
        </div>
      </div>
    </section>

    <section class="card filters">
      <div class="card-head">
        <h4>筛选条件</h4>
        <p>报名与成交类导出会套用下列条件；抽奖与展商类仅使用对应区块内的日期或全量。</p>
      </div>
      <div class="filter-grid">
        <label class="field"
          >报名审核状态
          <el-select v-model="exportStatus" clearable placeholder="全部状态">
            <el-option label="待审核" value="pending" />
            <el-option label="已通过" value="approved" />
            <el-option label="已驳回" value="rejected" />
            <el-option label="待补件" value="supplement" />
          </el-select>
        </label>
        <label class="field"
          >报名关键词
          <el-input
            v-model="reviewSearch"
            clearable
            placeholder="姓名、企业或手机号"
          />
        </label>
        <label class="field"
          >报名提交日期
          <el-date-picker
            v-model="reviewDates"
            type="daterange"
            value-format="YYYY-MM-DD"
            start-placeholder="开始"
            end-placeholder="结束"
            style="width: 100%"
          />
        </label>
        <label class="field"
          >抽奖日期
          <el-date-picker
            v-model="exportDates"
            type="daterange"
            value-format="YYYY-MM-DD"
            start-placeholder="开始"
            end-placeholder="结束"
            style="width: 100%"
          />
        </label>
        <label class="field"
          >成交展商
          <el-input v-model="transactionSearch" clearable placeholder="展商名称" />
        </label>
        <label class="field"
          >成交日期
          <el-date-picker
            v-model="transactionDates"
            type="daterange"
            value-format="YYYY-MM-DD"
            start-placeholder="开始"
            end-placeholder="结束"
            style="width: 100%"
          />
        </label>
        <label class="field"
          >成交核验
          <el-select v-model="verifyFilter" clearable placeholder="全部">
            <el-option label="通过" value="通过" />
            <el-option label="不通过" value="不通过" />
          </el-select>
        </label>
      </div>
    </section>

    <section v-for="group in grouped" :key="group.module" class="card">
      <div class="card-head">
        <h4>{{ group.module }}数据</h4>
      </div>
      <div class="export-grid">
        <article
          v-for="item in group.items"
          :key="item.title"
          class="export-item"
        >
          <div>
            <strong>{{ item.title }}</strong>
            <p>{{ item.hint }}</p>
          </div>
          <el-button type="primary" plain @click="exportTable(item)"
            >导出 CSV</el-button
          >
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.data-export {
  color: #253b30;
}
.hero,
.card {
  background: #fff;
  border: 1px solid #e0e9e2;
  border-radius: 12px;
  box-shadow: 0 2px 12px #182b3205;
  margin-bottom: 16px;
}
.hero {
  padding: 20px 24px;
}
.hero-intro {
  display: flex;
  align-items: center;
  gap: 14px;
}
.hero-icon {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: #eaf3ed;
  color: #277157;
  font-size: 18px;
  font-weight: 700;
}
.hero h3 {
  margin: 0;
  font-size: 17px;
}
.hero p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #809287;
}
.card {
  padding: 20px 24px 18px;
}
.card-head h4 {
  margin: 0;
  font-size: 16px;
}
.card-head p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #809287;
}
.filters .card-head {
  margin-bottom: 16px;
}
.filter-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #3a4f44;
}
.export-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}
.export-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid #e5ebe7;
  border-radius: 10px;
  background: #fafcfb;
}
.export-item strong {
  display: block;
  font-size: 15px;
  color: #284539;
}
.export-item p {
  margin: 5px 0 0;
  font-size: 12px;
  color: #84958c;
  line-height: 1.5;
}
@media (max-width: 960px) {
  .filter-grid,
  .export-grid {
    grid-template-columns: 1fr;
  }
}
</style>