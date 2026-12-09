<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import CopyText from "./CopyText.vue";
import { loadPrefs, savePrefs } from "./carnival-ops";

const route = useRoute();

const props = defineProps<{
  applications: any[];
  files: any[];
  history: any[];
  api: string;
  token: string;
}>();

const emit = defineEmits<{ review: [application: any] }>();

const prefsKey = "报名名单";
const search = ref("");
const status = ref("");
const dates = ref<string[]>([]);

onMounted(() => {
  const saved = loadPrefs(prefsKey, { search: "", status: "", dates: [] as string[] });
  search.value = saved.search;
  status.value = saved.status;
  dates.value = saved.dates;
  const q = String(route.query.q || "").trim();
  if (q) search.value = q;
});

watch([search, status, dates], () => {
  savePrefs(prefsKey, {
    search: search.value,
    status: status.value,
    dates: dates.value,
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
const preview = ref("");
const materialOpen = ref(false);
const materialLoading = ref(false);
const materialImages = ref<{ id: number; image: string; error: string }[]>([]);
const selected = ref<any>(null);

const statusTabs = [
  { value: "", label: "全部" },
  { value: "pending", label: "待审核" },
  { value: "approved", label: "通过" },
  { value: "rejected", label: "驳回" },
  { value: "supplement", label: "待补件" },
];

function label(s: string) {
  const map: Record<string, string> = {
    pending: "待审核",
    approved: "通过",
    supplement: "待补件",
    rejected: "驳回",
  };
  return map[s] || s;
}

function latestReview(id: number) {
  return (props.history || []).find((h: any) => h.application_id === id);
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

function inDateRange(row: any) {
  if (!dates.value?.length) return true;
  return [row.created_at, row.latest_submission].some(value => {
    const day = String(value || "").slice(0, 10);
    return day >= dates.value[0] && day <= dates.value[1];
  });
}

const filtered = computed(() =>
  props.applications.filter(
    (a: any) =>
      matchesApplicant(a, search.value) &&
      inDateRange(a) &&
      (!status.value || a.status === status.value),
  ),
);

const paged = computed(() => {
  const start = (page.value - 1) * pageSize;
  return filtered.value.slice(start, start + pageSize);
});

function fileCount(applicationId: number) {
  return props.files.filter((f: any) => f.application_id === applicationId).length;
}

watch([search, status, dates], () => {
  page.value = 1;
});

function authorization() {
  return { Authorization: "Bearer " + props.token };
}

async function openMaterials(row: any) {
  selected.value = row;
  materialOpen.value = true;
  materialImages.value = [];
  const list = props.files.filter((f: any) => f.application_id === row.id);
  if (!list.length) return;
  materialLoading.value = true;
  try {
    materialImages.value = await Promise.all(
      list.map(async (f: any) => {
        try {
          const response = await fetch(props.api + "/material/" + f.id, {
            headers: authorization(),
          });
          if (!response.ok) throw new Error("fail");
          return { id: f.id, image: (await response.json()).image, error: "" };
        } catch {
          return { id: f.id, image: "", error: "材料读取失败" };
        }
      }),
    );
  } finally {
    materialLoading.value = false;
  }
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

function exportList() {
  const headers = [
    "姓名",
    "企业或门店",
    "手机号",
    "首次提交",
    "最近提交",
    "审核状态",
    "审核人",
    "审核时间",
  ];
  const rows = filtered.value.map((r: any) => {
    const rev = latestReview(r.id);
    return [
      r.name,
      r.company,
      r.phone,
      r.created_at,
      r.latest_submission || r.created_at,
      label(r.status),
      rev?.reviewer || "",
      rev?.created || "",
    ];
  });
  downloadCsv("报名名单.csv", [headers, ...rows]);
}
</script>

<template>
  <div class="applicant-page">
    <section class="hero carnival-rise">
      <div class="hero-intro">
        <span class="hero-icon">名</span>
        <div>
          <h3>报名名单</h3>
          <p>
            按需求文档表4展示字段；支持审核状态、提交时间与关键词筛选。补件与重新提交在「资质审核」处理，历史留痕可查。
          </p>
        </div>
      </div>
      <el-button :disabled="!filtered.length" @click="exportList">导出名单</el-button>
    </section>

    <section class="card carnival-rise delay-1">
      <div class="toolbar">
        <el-input v-model="search" clearable placeholder="姓名、企业名或手机号" />
        <el-date-picker
          v-model="dates"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="提交开始"
          end-placeholder="提交结束"
        />
        <el-select v-model="status" clearable placeholder="审核状态" style="width: 132px">
          <el-option
            v-for="item in statusTabs.filter((t) => t.value)"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </div>
      <el-table :data="paged" stripe empty-text="暂无报名记录">
        <el-table-column prop="name" label="姓名" min-width="100" />
        <el-table-column label="企业名／门店名" min-width="140">
          <template #default="{ row }">{{ row.company || "未填写" }}</template>
        </el-table-column>
        <el-table-column label="手机号" min-width="128">
          <template #default="{ row }"><CopyText :text="row.phone" /></template>
        </el-table-column>
        <el-table-column label="资质凭证" width="108">
          <template #default="{ row }">
            <el-button
              v-if="fileCount(row.id)"
              link
              type="primary"
              @click="openMaterials(row)"
            >
              {{ fileCount(row.id) }} 份原图
            </el-button>
            <span v-else class="muted">未上传</span>
          </template>
        </el-table-column>
        <el-table-column label="提交时间" min-width="168">
          <template #default="{ row }">
            <div>首次 {{ row.created_at }}</div>
            <small>最近 {{ row.latest_submission || row.created_at }}</small>
          </template>
        </el-table-column>
        <el-table-column label="审核状态" width="96">
          <template #default="{ row }">
            <el-tag
              :type="
                row.status === 'approved'
                  ? 'success'
                  : row.status === 'rejected'
                    ? 'danger'
                    : 'warning'
              "
              effect="light"
            >
              {{ label(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="审核人／时间" min-width="150">
          <template #default="{ row }">
            <template v-if="latestReview(row.id)">
              {{ latestReview(row.id).reviewer || "未记录" }}
              <small>{{ latestReview(row.id).created }}</small>
            </template>
            <span v-else class="muted">尚未审核</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="88" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 'pending'"
              link
              type="primary"
              @click="emit('review', row)"
            >
              去审核
            </el-button>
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
      v-model="materialOpen"
      :title="(selected?.name || '') + ' · 资质凭证'"
      size="min(640px, 100vw)"
      append-to-body
      @close="selected = null"
    >
      <div v-loading="materialLoading" class="material-grid">
        <div v-for="f in materialImages" :key="f.id" class="material-item">
          <el-image
            v-if="f.image"
            :src="f.image"
            fit="contain"
            :preview-src-list="[f.image]"
            preview-teleported
          />
          <el-alert v-else :title="f.error" type="error" :closable="false" />
        </div>
        <el-empty
          v-if="!materialLoading && selected && !fileCount(selected.id)"
          description="暂无上传材料"
        />
      </div>
    </el-drawer>

    <div v-if="preview" class="veil" @click="preview = ''">
      <img :src="preview" alt="材料预览" />
    </div>
  </div>
</template>

<style scoped lang="scss">
@import "./carnival-motion.scss";
.applicant-page {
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
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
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
.hero h3 {
  margin: 0;
  font-size: 17px;
}
.hero p {
  margin: 8px 0 0;
  font-size: 13px;
  color: #6d8278;
  line-height: 1.6;
  max-width: 560px;
}
.card {
  padding: 20px 22px 14px;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}
.toolbar .el-input {
  width: 260px;
  max-width: 100%;
}
:deep(.el-table) small {
  display: block;
  color: #8b9a90;
  margin-top: 4px;
  font-size: 12px;
}
.muted {
  color: #9aa9a0;
  font-size: 13px;
}
.pager {
  margin-top: 12px;
  justify-content: flex-end;
}
.material-grid {
  display: grid;
  gap: 14px;
}
.material-item :deep(.el-image) {
  width: 100%;
  max-height: 360px;
  border: 1px solid #e8efea;
  border-radius: 8px;
}
.veil {
  position: fixed;
  inset: 0;
  z-index: 10000;
  background: #0009;
  display: grid;
  place-items: center;
  padding: 24px;
}
.veil img {
  max-width: 90vw;
  max-height: 85vh;
}
</style>