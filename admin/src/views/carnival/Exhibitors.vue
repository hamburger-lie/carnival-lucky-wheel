<script setup lang="ts">
import { computed, ref, watch } from "vue";
import CopyText from "./CopyText.vue";
import ExhibitorImport from "./ExhibitorImport.vue";

const props = defineProps<{ booths: any[]; settings: any; api: string; token: string }>();
const emit = defineEmits<{ refresh: [] }>();
const search = ref("");
const rate = ref<number | undefined>();
const ruleOpen = ref(false);
const addOpen = ref(false);
const editMode = ref<"" | "number" | "quota">("");
const selected = ref<any>(null);
const editNumber = ref("");
const editQuota = ref<number | undefined>();
const busy = ref(false);
const error = ref("");
const success = ref("");
const form = ref({ name: "", phone: "", boothNumber: "", area: 9 });

const rows = computed(() => {
  const term = search.value.trim().toLowerCase();
  return props.booths.filter(booth =>
    [booth.name, booth.contact_phone, booth.booth_number, booth.code, booth.inviteCode, booth.dealCode].some(value =>
      String(value || "").toLowerCase().includes(term),
    ),
  );
});
const issued = computed(() => props.booths.reduce((sum, booth) => sum + Number(booth.used || 0), 0));
const remaining = computed(() => props.booths.reduce((sum, booth) => sum + Math.max(0, Number(booth.quota || 0) - Number(booth.used || 0)), 0));
const displayRate = computed(() => Number(props.settings.areaRate ?? 4 / 9).toLocaleString("zh-CN", { maximumFractionDigits: 4 }));
const estimatedQuota = computed(() => Math.floor(Number(form.value.area || 0) * Number(props.settings.areaRate ?? 4 / 9)));
watch(ruleOpen, open => { if (open) { rate.value = Number(props.settings.areaRate ?? 4 / 9); error.value = ""; } });
function openAdd() {
  form.value = { name: "", phone: "", boothNumber: "", area: 9 };
  error.value = "";
  addOpen.value = true;
}
function openEdit(booth: any, mode: "number" | "quota") {
  selected.value = booth;
  editNumber.value = booth.booth_number || "";
  editQuota.value = Number(booth.quota);
  editMode.value = mode;
  error.value = "";
}
async function submit(path: string, payload: any, message: string) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const response = await fetch(props.api + "/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + props.token },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join("，") : result.message || "保存失败");
    ruleOpen.value = false;
    addOpen.value = false;
    editMode.value = "";
    if (path === "new-booth" && result.code) {
      success.value = `${message} · 展商专属码 ${result.code}`;
    } else success.value = message;
    emit("refresh");
  } catch (e: any) { error.value = e.message || "保存失败，请重试"; }
  finally { busy.value = false; }
}
function saveRule() {
  if (!Number.isFinite(rate.value) || Number(rate.value) <= 0) { error.value = "请输入大于 0 的换算系数"; return; }
  submit("settings", { ...props.settings, areaRate: rate.value }, "面积换算规则已保存");
}
function saveBooth() {
  if (!form.value.name.trim() || !form.value.boothNumber.trim() || !/^1\d{10}$/.test(form.value.phone) || !Number.isFinite(form.value.area) || form.value.area <= 0) {
    error.value = "请填写企业名称、正确的展商手机号、展位号和有效面积";
    return;
  }
  submit("new-booth", { ...form.value, name: form.value.name.trim(), boothNumber: form.value.boothNumber.trim() }, "展位已创建");
}
function saveEdit() {
  if (editMode.value === "number") {
    if (!editNumber.value.trim()) { error.value = "请填写展位号"; return; }
    submit("booth-number", { id: selected.value.id, number: editNumber.value.trim() }, "展位号已更新");
  } else {
    if (!Number.isSafeInteger(editQuota.value) || Number(editQuota.value) < 0) { error.value = "请输入非负整数额度"; return; }
    submit("quota", { id: selected.value.id, quota: editQuota.value }, "发放额度已更新");
  }
}
</script>

<template>
  <div class="exhibitors">
    <el-alert v-if="success" :title="success" type="success" show-icon closable @close="success = ''" class="feedback" />
    <section class="overview">
      <div class="overview-intro">
        <span class="overview-icon">㎡</span>
        <div><h3>面积换算规则</h3><p>新展位根据面积自动生成发放额度</p></div>
      </div>
      <div class="rate-value"><strong>{{ Number(displayRate.replaceAll(",", "")) !== Number(settings.areaRate ?? 4 / 9) ? "约 " : "" }}{{ displayRate }}</strong><span>次 / ㎡</span></div>
      <el-button @click="ruleOpen = true">调整规则</el-button>
    </section>
    <section class="list-card">
      <div class="list-heading">
        <div><h3>展商列表 <span class="count">{{ booths.length }}</span></h3><p>每家企业固定一个 6 位字母数字专属码，报名归属和成交核验共用。</p></div>
        <div class="exhibitor-actions">
          <ExhibitorImport :api="api" :token="token" @refresh="emit('refresh')" />
          <el-button type="primary" @click="openAdd">＋ 新增展位</el-button>
        </div>
      </div>
      <div class="list-toolbar">
        <el-input v-model="search" clearable placeholder="搜索企业名称、展位号或手机号" aria-label="搜索展商" />
        <div class="totals"><span>已发放 <b>{{ issued }}</b></span><span>剩余 <b>{{ remaining }}</b></span></div>
      </div>
      <el-table :data="rows" empty-text="暂无匹配的展商" class="exhibitor-table">
        <el-table-column label="企业 / 联系人" min-width="180"><template #default="{ row }"><strong>{{ row.name }}</strong><small>{{ row.contact_phone }}</small></template></el-table-column>
        <el-table-column label="展位" min-width="130"><template #default="{ row }"><span>{{ row.booth_number || "未填写" }}</span><small>{{ row.area }} ㎡</small></template></el-table-column>
        <el-table-column label="展商专属码" min-width="140">
          <template #default="{ row }">
            <CopyText v-if="row.code" :text="row.code" class="code pub-code" title="点击复制 6 位展商专属码" />
            <span v-else class="muted">生成中…</span>
          </template>
        </el-table-column>
        <el-table-column label="发放额度" min-width="170"><template #default="{ row }"><strong>{{ row.used }} <span class="quota-divider">/ {{ row.quota }}</span></strong><small>已发放 / 总额度 · 剩余 {{ Math.max(0, row.quota - row.used) }}</small></template></el-table-column>
        <el-table-column label="操作" width="165" fixed="right"><template #default="{ row }"><el-button link type="primary" @click="openEdit(row, 'number')">修改展位号</el-button><el-button link type="primary" @click="openEdit(row, 'quota')">调整额度</el-button></template></el-table-column>
      </el-table>
    </section>

    <el-dialog v-model="ruleOpen" title="调整面积换算规则" width="min(480px, 94vw)" append-to-body :close-on-click-modal="!busy">
      <p class="dialog-note">新展位的额度 = 展位面积 × 每平方米发放次数，结果向下取整。</p>
      <label class="field">每平方米发放次数<el-input-number v-model="rate" :min="0" :step="0.1" :controls="false" aria-label="每平方米发放次数" /></label>
      <el-alert v-if="error" :title="error" type="error" :closable="false" class="dialog-error" />
      <template #footer><el-button :disabled="busy" @click="ruleOpen = false">取消</el-button><el-button type="primary" :loading="busy" @click="saveRule">保存规则</el-button></template>
    </el-dialog>
    <el-dialog v-model="addOpen" title="新增展位" width="min(540px, 94vw)" append-to-body :close-on-click-modal="!busy">
      <div class="dialog-grid">
        <label class="field">企业名称<el-input v-model="form.name" placeholder="请输入企业名称" /></label>
        <label class="field">展商账号手机号<el-input v-model="form.phone" placeholder="请输入已登记的展商手机号" /></label>
        <label class="field">展位号<el-input v-model="form.boothNumber" placeholder="例如 A08" /></label>
        <label class="field">展位面积（㎡）<el-input-number v-model="form.area" :min="0.01" :step="1" :controls="false" aria-label="展位面积" /></label>
      </div>
      <div class="estimate">按当前规则预计可发放 <strong>{{ estimatedQuota }}</strong> 次</div>
      <el-alert v-if="error" :title="error" type="error" :closable="false" class="dialog-error" />
      <template #footer><el-button :disabled="busy" @click="addOpen = false">取消</el-button><el-button type="primary" :loading="busy" @click="saveBooth">创建展位</el-button></template>
    </el-dialog>
    <el-dialog :model-value="!!editMode" :title="editMode === 'number' ? '修改展位号' : '调整发放额度'" width="min(480px, 94vw)" append-to-body :close-on-click-modal="!busy" @close="!busy && (editMode = '')">
      <p class="dialog-note">{{ selected?.name }}<template v-if="editMode === 'quota'"> · 已发放 {{ selected?.used }} 次</template></p>
      <label v-if="editMode === 'number'" class="field">展位号<el-input v-model="editNumber" placeholder="请输入展位号" /></label>
      <label v-else class="field">总发放额度<el-input-number v-model="editQuota" :min="0" :step="1" step-strictly :controls="false" aria-label="总发放额度" /></label>
      <el-alert v-if="error" :title="error" type="error" :closable="false" class="dialog-error" />
      <template #footer><el-button :disabled="busy" @click="editMode = ''">取消</el-button><el-button type="primary" :loading="busy" @click="saveEdit">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<style scoped>
.exhibitor-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.exhibitor-actions :deep(.el-button + .el-button) { margin-left: 0; }
.exhibitors{color:#253b30}.feedback{margin-bottom:16px}.overview,.list-card{background:#fff;border:1px solid #e0e9e2;border-radius:12px;box-shadow:0 2px 12px #182b3205}.overview{display:flex;align-items:center;gap:22px;padding:20px 24px;margin-bottom:16px}.overview-intro{display:flex;align-items:center;gap:14px;flex:1}.overview-icon{width:44px;height:44px;display:grid;place-items:center;border-radius:10px;background:#eaf3ed;color:#277157;font-size:16px;font-weight:700}.overview h3,.list-heading h3{margin:0;font-size:17px;color:#233c30}.overview p,.list-heading p{margin:5px 0 0;font-size:13px;color:#809287}.rate-value{display:flex;align-items:baseline;gap:7px;white-space:nowrap}.rate-value strong{font-size:24px;color:#215f49;letter-spacing:-.02em}.rate-value span{font-size:13px;color:#809287}.list-card{padding:23px 24px 14px}.list-heading{display:flex;justify-content:space-between;align-items:center;gap:20px}.count{font-size:12px;color:#59816c;background:#eaf3ed;padding:3px 8px;border-radius:12px;vertical-align:middle;margin-left:5px}.list-toolbar{display:flex;align-items:center;justify-content:space-between;gap:15px;margin:22px 0 10px}.list-toolbar .el-input{width:320px;max-width:100%}.totals{display:flex;gap:22px;color:#82938a;font-size:13px;white-space:nowrap}.totals b{color:#2d5741;font-size:16px;margin-left:3px}.exhibitor-table small{display:block;color:#8b9a90;margin-top:5px;font-size:12px}.exhibitor-table strong{color:#283d31}.code{font-size:12px;color:#657e70;overflow-wrap:anywhere}.pub-code{font-family:ui-monospace,Consolas,monospace;font-weight:600;letter-spacing:.12em;color:#216448}.muted{color:#9aaca0;font-size:12px}.quota-divider{font-weight:400;color:#8a9d90}.field{display:flex;flex-direction:column;gap:8px;margin:0 0 18px;font-size:14px;font-weight:600;color:#32483c}.field :deep(.el-input-number){width:100%}.field :deep(.el-input-number .el-input__inner){text-align:left}.dialog-note{margin:0 0 20px;color:#718278;line-height:1.7}.dialog-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}.estimate{padding:12px 14px;border-radius:8px;background:#edf5ef;color:#63806e;font-size:13px}.estimate strong{color:#216448;font-size:17px;margin:0 3px}.dialog-error{margin-top:14px}@media(max-width:700px){.overview{flex-wrap:wrap;gap:15px}.overview-intro{min-width:100%}.list-toolbar{align-items:flex-start;flex-direction:column}.list-toolbar .el-input{width:100%}.dialog-grid{grid-template-columns:1fr}}
</style>
