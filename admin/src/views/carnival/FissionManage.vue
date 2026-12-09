<script setup lang="ts">
import { computed, ref, watch } from "vue";

const props = defineProps<{
  applications: any[];
  invitations: any[];
  settings: any;
  api: string;
  token: string;
}>();
const emit = defineEmits<{ refresh: [] }>();

const inviteLimit = ref(3);
const busy = ref(false);
const success = ref("");
const error = ref("");

watch(
  () => props.settings,
  value => {
    if (value) inviteLimit.value = value.inviteLimit ?? 3;
  },
  { immediate: true, deep: true },
);

const invitationIndex = computed(() => {
  const result = new Map<number, { total: number; names: string[] }>();
  for (const invite of props.invitations || []) {
    const entry = result.get(invite.inviter_id) || { total: 0, names: [] };
    if (invite.status === "approved") entry.total++;
    const tag =
      invite.status === "approved"
        ? ""
        : invite.status === "pending"
          ? "（待审核）"
          : invite.status === "rejected"
            ? "（已驳回）"
            : invite.status === "supplement"
              ? "（待补件）"
              : "";
    entry.names.push(invite.invitee + tag);
    result.set(invite.inviter_id, entry);
  }
  return result;
});

const ranking = computed(() =>
  (props.applications || [])
    .map((a: any) => ({
      ...a,
      total: invitationIndex.value.get(a.user_id)?.total || 0,
      invitees: invitationIndex.value.get(a.user_id)?.names || [],
    }))
    .sort((a: any, b: any) => b.total - a.total || a.id - b.id),
);

const activeInviters = computed(
  () => ranking.value.filter((row: any) => row.total > 0).length,
);
const totalSuccess = computed(() =>
  ranking.value.reduce((sum: number, row: any) => sum + row.total, 0),
);

async function saveLimit() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const response = await fetch(props.api + "/settings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + props.token,
      },
      body: JSON.stringify({
        ...props.settings,
        inviteLimit: inviteLimit.value,
      }),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        Array.isArray(result.message)
          ? result.message.join("，")
          : result.message || "保存失败",
      );
    success.value = "裂变奖励上限已保存";
    emit("refresh");
  } catch (e: any) {
    error.value = e.message || "保存失败，请重试";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="fission">
    <el-alert
      v-if="success"
      :title="success"
      type="success"
      show-icon
      closable
      class="feedback"
      @close="success = ''"
    />
    <section class="hero">
      <div class="hero-intro">
        <span class="hero-icon">裂</span>
        <div>
          <h3>裂变管理</h3>
          <p>设置邀请奖励上限，查看裂变名单与排行榜（与买家端榜单口径一致）。</p>
        </div>
      </div>
      <div class="hero-stats">
        <div class="stat">
          <strong>{{ activeInviters }}</strong>
          <span>有成功邀请的买家</span>
        </div>
        <div class="stat"
          ><strong>{{ totalSuccess }}</strong
          ><span>累计成功邀请次数</span></div
        >
      </div>
    </section>

    <section class="card limit-card">
      <div class="card-head">
        <h4>奖励上限</h4>
        <p>每位买家通过邀请获批的新买家数量达到上限后，不再发放邀请奖励券。</p>
      </div>
      <div class="limit-row">
        <label class="field"
          >每人成功邀请奖励上限
          <el-input-number v-model="inviteLimit" :min="0" :step="1" step-strictly />
        </label>
        <el-button type="primary" :loading="busy" @click="saveLimit">保存上限</el-button>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h4>裂变排行榜</h4>
        <p>按审核通过的受邀人数排序，可展开查看被邀请人及状态。</p>
      </div>
      <el-table :data="ranking" stripe empty-text="暂无裂变数据">
        <el-table-column type="index" label="排名" width="70" />
        <el-table-column label="邀请人" min-width="140">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small>{{ row.phone }}</small>
          </template>
        </el-table-column>
        <el-table-column prop="company" label="企业或门店" min-width="140" />
        <el-table-column prop="total" label="成功邀请" width="110" />
        <el-table-column label="被邀请人" min-width="240">
          <template #default="{ row }">
            <span v-if="row.invitees.length">{{ row.invitees.join("、") }}</span>
            <span v-else class="muted">暂无</span>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-alert v-if="error" :title="error" type="error" :closable="false" class="feedback" />
  </div>
</template>

<style scoped>
.fission {
  color: #253b30;
}
.feedback {
  margin-bottom: 16px;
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
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 20px 24px;
  flex-wrap: wrap;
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
  color: #233c30;
}
.hero p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #809287;
  line-height: 1.6;
  max-width: 520px;
}
.hero-stats {
  display: flex;
  gap: 28px;
}
.stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.stat strong {
  font-size: 24px;
  color: #215f49;
}
.stat span {
  font-size: 12px;
  color: #82938a;
}
.card {
  padding: 22px 24px 14px;
}
.card-head {
  margin-bottom: 16px;
}
.card-head h4 {
  margin: 0;
  font-size: 16px;
  color: #2a4236;
}
.card-head p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #809287;
}
.limit-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #32483c;
}
small {
  display: block;
  color: #8b9a90;
  margin-top: 4px;
  font-size: 12px;
  font-weight: 400;
}
.muted {
  color: #9aa89f;
}
</style>