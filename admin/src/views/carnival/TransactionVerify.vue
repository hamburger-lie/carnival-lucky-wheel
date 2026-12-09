<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import CopyText from "./CopyText.vue";
import { loadPrefs, savePrefs } from "./carnival-ops";

const route = useRoute();
import {
  TRANSACTION_CSV_EXTRA_HEADERS,
  grantLabel,
  grantTagType,
  listEvidence,
  maskPhone,
  transactionExportExtras,
  verificationStatus,
  verifyTagType,
  ocrDisplayText,
  ocrMatchSummary,
} from "./transaction-verify-utils";

const props = defineProps<{
  transactions: any[];
  evidence: any[];
  api: string;
  token: string;
}>();

const emit = defineEmits<{ notice: [message: string] }>();

const prefsKey = "成交核验";
const search = ref("");
const dates = ref<string[]>([]);
const verifyFilter = ref("");

onMounted(() => {
  const saved = loadPrefs(prefsKey, {
    search: "",
    dates: [] as string[],
    verifyFilter: "",
  });
  search.value = saved.search;
  dates.value = saved.dates;
  verifyFilter.value = saved.verifyFilter;
  const q = String(route.query.q || "").trim();
  if (q) search.value = q;
});

watch([search, dates, verifyFilter], () => {
  savePrefs(prefsKey, {
    search: search.value,
    dates: dates.value,
    verifyFilter: verifyFilter.value,
  });
});

watch(
  () => route.query.q,
  value => {
    const q = String(value || "").trim();
    if (q) search.value = q;
  },
);
const page = ref(1);
const pageSize = 20;

const drawerOpen = ref(false);
const selected = ref<any>(null);
const imageLoading = ref(false);
const previewImages = ref<string[]>([]);

const filtered = computed(() =>
  props.transactions.filter((t: any) => {
    const term = search.value.trim().toLowerCase();
    const haystack = [t.booth, t.name, t.phone, String(t.id), String(t.amount)]
      .join(" ")
      .toLowerCase();
    const inTerm = !term || haystack.includes(term);
    const day = String(t.created_at || "").slice(0, 10);
    const inRange =
      !dates.value?.length || (day >= dates.value[0] && day <= dates.value[1]);
    const verify = verificationStatus(t, props.evidence);
    const inVerify = !verifyFilter.value || verify === verifyFilter.value;
    return inTerm && inRange && inVerify;
  }),
);

const paged = computed(() => {
  const start = (page.value - 1) * pageSize;
  return filtered.value.slice(start, start + pageSize);
});

const stats = computed(() => {
  let pass = 0;
  let fail = 0;
  let pending = 0;
  let granted = 0;
  for (const row of props.transactions) {
    const v = verificationStatus(row, props.evidence);
    if (v === "通过") pass++;
    else if (v === "不通过") fail++;
    else pending++;
    if (row.status === "confirmed") granted++;
  }
  return {
    total: props.transactions.length,
    pass,
    fail,
    pending,
    granted,
  };
});

watch([search, dates, verifyFilter], () => {
  page.value = 1;
});

function authorization() {
  return { Authorization: "Bearer " + props.token };
}

function evidenceApiOrder(id: number) {
  return listEvidence(props.evidence, id);
}

function evidenceRows(id: number) {
  return evidenceApiOrder(id).sort(
    (a: any, b: any) => Number(b.current) - Number(a.current),
  );
}

function currentEvidenceBlock(row: any) {
  const rows = evidenceRows(row.id);
  return rows.find((b: any) => Number(b.current) === 1) || rows[0];
}

function rowMatch(row: any) {
  const block = currentEvidenceBlock(row);
  if (!block?.parsed) return null;
  return ocrMatchSummary(block.parsed, row.booth, row.amount);
}

async function openDetail(row: any) {
  selected.value = row;
  drawerOpen.value = true;
  previewImages.value = [];
  const ordered = evidenceRows(row.id);
  const apiOrder = evidenceApiOrder(row.id);
  if (!ordered.length) return;
  imageLoading.value = true;
  try {
    const images: string[] = [];
    for (const block of ordered) {
      const index = apiOrder.indexOf(block);
      if (index < 0) {
        images.push("");
        continue;
      }
      const response = await fetch(
        props.api + "/evidence-image/" + row.id + "/" + index,
        { headers: authorization() },
      );
      if (response.ok) {
        images.push((await response.json()).image);
      } else images.push("");
    }
    previewImages.value = images;
  } catch {
    emit("notice", "凭证图片读取失败");
  } finally {
    imageLoading.value = false;
  }
}

function closeDrawer() {
  drawerOpen.value = false;
  selected.value = null;
  previewImages.value = [];
}

function downloadCsv(filename: string, rows: unknown[][]) {
  const blob = new Blob(
    [
      "\ufeff" +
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

function exportFiltered() {
  const headers = [
    "单号",
    "展商",
    "买家",
    "手机号",
    "金额",
    "提交时间",
    "成交状态",
    ...TRANSACTION_CSV_EXTRA_HEADERS,
  ];
  const rows = filtered.value.map((r: any) => [
    r.id,
    r.booth,
    r.name,
    r.phone,
    r.amount,
    r.created_at,
    grantLabel(r.status),
    ...transactionExportExtras(r, props.evidence),
  ]);
  downloadCsv("成交核验记录.csv", [headers, ...rows]);
}
</script>

<template>
  <div class="verify-page">
    <section class="hero carnival-rise">
      <div class="hero-intro">
        <span class="hero-icon">核</span>
        <div>
          <h3>成交核验记录</h3>
          <p>
            买家或展商提交成交凭证后，系统用<strong>本地 OCR</strong>识别全文，并比对展商名称与实付金额。列表可直接看识别段落与比对结论，点「原图与全文」查看凭证大图。
          </p>
        </div>
      </div>
    </section>

    <section class="stats carnival-rise delay-1">
      <article v-for="item in [
        { label: '全部记录', value: stats.total, note: '开单与核验留痕' },
        { label: '核验通过', value: stats.pass, note: '凭证比对一致' },
        { label: '核验不通过', value: stats.fail, note: '金额或展商不符' },
        { label: '已发放券', value: stats.granted, note: '买家已确认成交' },
      ]" :key="item.label">
        <span>{{ item.label }}</span>
        <strong>{{ item.value }}</strong>
        <small>{{ item.note }}</small>
      </article>
    </section>

    <section class="card carnival-rise delay-2">
      <div class="card-head">
        <div>
          <h4>明细列表 <span class="count">{{ filtered.length }}</span></h4>
          <p>支持按展商、买家、时间与核验结论筛选</p>
        </div>
        <el-button :disabled="!filtered.length" @click="exportFiltered">导出当前筛选</el-button>
      </div>
      <div class="toolbar">
        <el-input v-model="search" clearable placeholder="展商、买家姓名或手机号" />
        <el-date-picker
          v-model="dates"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
        />
        <el-select v-model="verifyFilter" clearable placeholder="核验结论" style="width: 140px">
          <el-option label="通过" value="通过" />
          <el-option label="不通过" value="不通过" />
          <el-option label="待核验" value="待核验" />
        </el-select>
      </div>
      <el-table :data="paged" stripe empty-text="暂无匹配的成交记录">
        <el-table-column label="买家" min-width="140">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small><CopyText :text="row.phone" masked /></small>
          </template>
        </el-table-column>
        <el-table-column label="展商 / 金额" min-width="150">
          <template #default="{ row }">
            <strong>{{ row.booth }}</strong>
            <small>{{ row.amount }} 元 · #{{ row.id }}</small>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="提交时间" min-width="168" />
        <el-table-column label="核验结论" width="108">
          <template #default="{ row }">
            <el-tag :type="verifyTagType(verificationStatus(row, evidence))" effect="light">
              {{ verificationStatus(row, evidence) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="OCR 识别与比对" min-width="280">
          <template #default="{ row }">
            <template v-if="currentEvidenceBlock(row)">
              <pre class="ocr-cell">{{ ocrDisplayText(currentEvidenceBlock(row).parsed) }}</pre>
              <div v-if="rowMatch(row)" class="match-tags">
                <el-tag
                  size="small"
                  :type="rowMatch(row)!.nameOk ? 'success' : 'danger'"
                  effect="plain"
                >
                  展商名 {{ rowMatch(row)!.nameOk ? "一致" : "不一致" }}
                </el-tag>
                <el-tag
                  size="small"
                  :type="rowMatch(row)!.amountOk ? 'success' : 'danger'"
                  effect="plain"
                >
                  金额
                  {{
                    rowMatch(row)!.amounts.length
                      ? rowMatch(row)!.amounts.join("/")
                      : "未识别"
                  }}
                  · 录入 {{ row.amount }}
                </el-tag>
              </div>
              <p v-if="currentEvidenceBlock(row).reason" class="fail-reason">
                {{ currentEvidenceBlock(row).reason }}
              </p>
            </template>
            <span v-else class="muted">暂无凭证</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="108" fixed="right">
          <template #default="{ row }">
            <el-button
              type="primary"
              link
              :disabled="!evidenceRows(row.id).length"
              @click="openDetail(row)"
            >
              原图与全文
            </el-button>
          </template>
        </el-table-column>
        <el-table-column label="发放" width="124">
          <template #default="{ row }">
            <el-tag :type="grantTagType(row.status)" effect="plain">{{
              grantLabel(row.status)
            }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination
        v-if="filtered.length"
        v-model:current-page="page"
        :total="filtered.length"
        :page-size="pageSize"
        layout="total, prev, pager, next"
        class="pager"
      />
    </section>

    <el-drawer
      :model-value="drawerOpen"
      :title="(selected?.booth || '') + ' · 凭证比对 #'+ (selected?.id || '')"
      size="min(880px, 100vw)"
      append-to-body
      class="verify-drawer"
      @close="closeDrawer"
    >
      <template v-if="selected">
        <div class="detail-grid">
          <section class="detail-block">
            <h5>录入信息（买家提交）</h5>
            <ul>
              <li>展商：{{ selected.booth }}</li>
              <li>买家：{{ selected.name }}（{{ selected.phone }}）</li>
              <li>金额：{{ selected.amount }} 元</li>
              <li>时间：{{ selected.created_at }}</li>
              <li>
                核验结论：
                <strong>{{ verificationStatus(selected, evidence) }}</strong>
              </li>
            </ul>
          </section>
          <section
            v-if="currentEvidenceBlock(selected) && rowMatch(selected)"
            class="detail-block match-panel"
          >
            <h5>机器比对结果</h5>
            <ul class="match-list">
              <li :class="{ ok: rowMatch(selected)!.nameOk, bad: !rowMatch(selected)!.nameOk }">
                展商名称：{{ rowMatch(selected)!.nameOk ? "识别中包含「" + selected.booth + "」" : "识别中未找到展商名" }}
              </li>
              <li :class="{ ok: rowMatch(selected)!.amountOk, bad: !rowMatch(selected)!.amountOk }">
                成交金额：录入 {{ selected.amount }} 元；识别到
                {{
                  rowMatch(selected)!.amounts.length
                    ? rowMatch(selected)!.amounts.join(" / ") + " 元"
                    : "（无实付/合计字段）"
                }}
              </li>
            </ul>
          </section>
        </div>
        <div
          v-for="(block, blockIndex) in evidenceRows(selected.id)"
          :key="blockIndex"
          class="evidence-card"
        >
          <div class="evidence-head">
            <el-tag
              :type="block.reason ? 'danger' : 'success'"
              size="small"
              effect="dark"
            >
              {{ Number(block.current) === 1 ? "当前凭证" : "历史尝试" }} ·
              {{ block.reason ? "不通过" : "通过" }}
            </el-tag>
            <span v-if="block.reason" class="reason">{{ block.reason }}</span>
            <CopyText
              v-if="block.parsed"
              :text="block.parsed"
              class="copy-ocr"
              title="复制全部 OCR 文字"
            >复制 OCR 全文</CopyText>
          </div>
          <div class="evidence-body">
            <div v-loading="imageLoading" class="image-pane">
              <el-image
                v-if="previewImages[blockIndex]"
                :src="previewImages[blockIndex]"
                fit="contain"
                :preview-src-list="previewImages.filter(Boolean)"
                :initial-index="blockIndex"
                preview-teleported
              />
              <p v-else-if="!imageLoading" class="muted">凭证原图加载失败或不存在</p>
            </div>
            <div class="text-pane">
              <h6>识别全文</h6>
              <pre class="ocr-full">{{ block.parsed || "（无识别文字）" }}</pre>
            </div>
          </div>
        </div>
        <el-empty
          v-if="!evidenceRows(selected.id).length"
          description="该记录尚未上传凭证"
        />
      </template>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
@import "./carnival-motion.scss";
.verify-page {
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
  gap: 14px;
  align-items: flex-start;
}
.hero-icon {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: #eaf3ed;
  color: #277157;
  display: grid;
  place-items: center;
  font-weight: 700;
  flex-shrink: 0;
}
.hero h3,
.card-head h4 {
  margin: 0;
  font-size: 17px;
  color: #233c30;
}
.hero p,
.card-head p {
  margin: 8px 0 0;
  font-size: 13px;
  color: #6d8278;
  line-height: 1.65;
}
.hero strong {
  font-weight: 600;
  color: #2a5f48;
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.stats article {
  background: #fff;
  border: 1px solid #e0e9e2;
  border-radius: 12px;
  padding: 16px 18px;
}
.stats span {
  font-size: 13px;
  color: #708578;
}
.stats strong {
  display: block;
  font-size: 28px;
  margin: 8px 0 4px;
  color: #1f3f30;
}
.stats small {
  font-size: 12px;
  color: #92a39a;
}
.card {
  padding: 22px 24px 16px;
}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 16px;
}
.count {
  font-size: 12px;
  color: #59816c;
  background: #eaf3ed;
  padding: 2px 8px;
  border-radius: 12px;
  margin-left: 6px;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}
.toolbar .el-input {
  width: 280px;
  max-width: 100%;
}
:deep(.el-table) small {
  display: block;
  color: #8b9a90;
  margin-top: 4px;
  font-size: 12px;
}
.ocr-cell {
  margin: 0 0 8px;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.5;
  color: #3d5348;
  background: #f6faf7;
  border: 1px solid #e4ece7;
  border-radius: 8px;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 120px;
  overflow: auto;
  font-family: inherit;
}
.match-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 4px;
}
.fail-reason {
  margin: 6px 0 0;
  font-size: 12px;
  color: #b45a4a;
  line-height: 1.45;
}
.muted {
  color: #9aa9a0;
  font-size: 13px;
}
.pager {
  margin-top: 14px;
  justify-content: flex-end;
}
.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-bottom: 18px;
}
.detail-block {
  background: #f4f8f5;
  border-radius: 10px;
  padding: 14px 16px;
}
.detail-block h5 {
  margin: 0 0 10px;
  font-size: 14px;
  color: #2d4a3c;
}
.detail-block ul {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  color: #5d7268;
  line-height: 1.65;
}
.rules {
  list-style: decimal;
}
.evidence-card {
  border: 1px solid #e3ebe5;
  border-radius: 10px;
  padding: 14px 16px 16px;
  margin-bottom: 14px;
}
.evidence-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.reason {
  font-size: 13px;
  color: #b45a4a;
}
.match-panel .match-list {
  list-style: none;
  padding: 0;
}
.match-list li {
  padding: 8px 10px;
  margin-bottom: 8px;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.5;
}
.match-list li.ok {
  background: #e8f5ec;
  color: #2a5f48;
}
.match-list li.bad {
  background: #fceeed;
  color: #9a3f34;
}
.evidence-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.text-pane h6 {
  margin: 0 0 8px;
  font-size: 13px;
  color: #5d7268;
}
.ocr-full {
  margin: 0;
  padding: 12px;
  background: #fafcfb;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.55;
  color: #1f3429;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: min(420px, 50vh);
  overflow: auto;
  border: 1px solid #e3ebe5;
}
.image-pane {
  min-height: 200px;
}
.image-pane :deep(.el-image) {
  width: 100%;
  min-height: 200px;
  max-height: min(480px, 55vh);
  border-radius: 8px;
  border: 1px solid #e8efea;
  background: #f0f4f1;
}
.copy-ocr {
  margin-left: auto;
  font-size: 12px;
  color: #3a7d5c;
}
:global(.verify-drawer .el-drawer__body) {
  padding-top: 8px;
  overflow-y: auto;
}
@media (max-width: 900px) {
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .detail-grid {
    grid-template-columns: 1fr;
  }
  .evidence-body {
    grid-template-columns: 1fr;
  }
}
</style>