<script setup lang="ts">
import { ref } from "vue";

const props = defineProps<{ api: string; token: string }>();
const emit = defineEmits<{ refresh: [] }>();
const open = ref(false);
const busy = ref(false);
const error = ref("");
const filename = ref("");
const picker = ref<HTMLInputElement | null>(null);
type ImportRow = { name: string; phone: string; boothNumber: string; area: string };
type ImportResult = { line: number; status: "created" | "skipped" | "failed"; code?: string; message?: string };
const rows = ref<ImportRow[]>([]);
const results = ref<ImportResult[]>([]);
const statusLabels = { created: "已导入", skipped: "已存在", failed: "失败" };

function reset() {
  error.value = "";
  filename.value = "";
  rows.value = [];
  results.value = [];
}

function downloadTemplate() {
  const file = new Blob(["\ufeff企业名称,展商手机号,展位号,展位面积\r\n"], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "展商批量导入模板.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function request<T>(path: string, payload: object): Promise<T> {
  const response = await fetch(props.api + "/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + props.token },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "操作失败，请重试");
  return data;
}

async function selectFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  reset();
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !["csv", "xlsx", "xls", "txt", "docx", "doc"].includes(extension)) {
    error.value = "请选择 CSV、Excel、TXT 或 Word 文件";
    return;
  }
  if (!file.size || file.size > 2 * 1024 * 1024) {
    error.value = "请选择 2 MB 以内的非空文件";
    return;
  }
  busy.value = true;
  try {
    const content = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",", 2)[1]);
      reader.onerror = () => reject(new Error("读取文件失败"));
      reader.readAsDataURL(file);
    });
    const preview = await request<{ rows: ImportRow[] }>("preview-booth-import", { extension, content });
    rows.value = preview.rows;
    filename.value = file.name;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "读取文件失败";
  } finally {
    busy.value = false;
  }
}

async function confirmImport() {
  if (busy.value || !rows.value.length) return;
  busy.value = true;
  error.value = "";
  try {
    const response = await request<{ results: ImportResult[] }>("import-booths", {
      rows: rows.value.map(row => ({ ...row, area: Number(row.area) })),
    });
    results.value = response.results;
    emit("refresh");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "导入失败";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <el-button @click="reset(); open = true">批量导入展商</el-button>
  <el-dialog v-model="open" title="批量导入展商" width="min(740px, 94vw)" append-to-body
    :close-on-click-modal="!busy" :close-on-press-escape="!busy" :show-close="!busy">
    <p class="import-note">首行填写企业名称、展商手机号、展位号和展位面积。手机号须已登记为展商账号，面积单位为平方米。</p>
    <p class="import-note">Excel 读取首个工作表，Word 请使用表格，TXT 请用制表符分列。单次最多 500 条，文件不超过 2 MB。</p>
    <div class="import-controls">
      <input ref="picker" type="file" accept=".csv,.xlsx,.xls,.txt,.docx,.doc" hidden @change="selectFile" />
      <el-button :disabled="busy" @click="picker?.click()">选择导入文件</el-button>
      <el-button link type="primary" @click="downloadTemplate">下载 CSV 模板</el-button>
      <span v-if="filename">{{ filename }} · {{ rows.length }} 条</span>
    </div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <template v-if="results.length">
      <p role="status">成功 {{ results.filter(row => row.status === "created").length }} 条，跳过 {{ results.filter(row => row.status === "skipped").length }} 条，失败 {{ results.filter(row => row.status === "failed").length }} 条。</p>
      <el-table :data="results" max-height="340">
        <el-table-column prop="line" label="表格记录行" width="105" />
        <el-table-column label="企业名称" min-width="135">
          <template #default="{ row }">{{ rows[row.line - 2]?.name }}</template>
        </el-table-column>
        <el-table-column label="结果" width="85">
          <template #default="{ row }">{{ statusLabels[row.status as ImportResult["status"]] }}</template>
        </el-table-column>
        <el-table-column prop="code" label="展商专属码" width="115" />
        <el-table-column prop="message" label="失败原因" min-width="150" />
      </el-table>
    </template>
    <el-table v-else-if="rows.length" :data="rows" max-height="340">
      <el-table-column prop="name" label="企业名称" min-width="160" />
      <el-table-column prop="phone" label="展商手机号" min-width="130" />
      <el-table-column prop="boothNumber" label="展位号" min-width="100" />
      <el-table-column prop="area" label="展位面积（㎡）" min-width="135" />
    </el-table>
    <template #footer>
      <el-button :disabled="busy" @click="open = false">{{ results.length ? "关闭" : "取消" }}</el-button>
      <el-button v-if="!results.length" type="primary" :loading="busy" :disabled="!rows.length" @click="confirmImport">确认导入</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.import-note { margin: 0 0 8px; color: #54645a; line-height: 1.6; }
.import-controls { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; margin: 16px 0; }
.import-controls :deep(.el-button + .el-button) { margin-left: 0; }
.import-controls span { color: #54645a; overflow-wrap: anywhere; }
</style>
