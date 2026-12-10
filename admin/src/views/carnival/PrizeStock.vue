<script setup lang="ts">
import { computed, ref } from "vue";

const props = defineProps<{ prizes: any[]; draws: any[]; rates: any[]; api: string; token: string }>();
const emit = defineEmits<{ refresh: []; notice: [message: string] }>();

const dialog = ref(false);
const history = ref<any>(null);
const busy = ref(false);
const error = ref("");

const winners = computed(() =>
  props.draws.filter((d: any) => d.prize_id === history.value?.id),
);

const form = ref({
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

function openNew() {
  error.value = "";
  form.value = {
    id: 0,
    name: "",
    pool: "qualification",
    total: 1,
    weight: 0,
    probability: 0,
    image: "",
    description: "",
    prize_date: "",
  };
  dialog.value = true;
}

function openEdit(p: any) {
  error.value = "";
  form.value = {
    id: p.id,
    name: p.name,
    pool: p.pool,
    total: p.total,
    weight: p.weight,
    probability:
      (props.rates?.find((r: any) => r.prize_id === p.id)?.basis_points || 0) / 10000,
    image: p.image || "",
    description: p.description || "",
    prize_date: p.prize_date?.slice(0, 10) || "",
  };
  dialog.value = true;
}

async function save() {
  if (busy.value) return;
  error.value = "";
  if (!form.value.name.trim()) {
    error.value = "请填写奖品名称";
    return;
  }
  busy.value = true;
  try {
    const response = await fetch(props.api + "/prizes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + props.token,
      },
      body: JSON.stringify(form.value),
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(
        Array.isArray(data.message) ? data.message.join("，") : data.message || "保存失败",
      );
    dialog.value = false;
    emit("notice", "奖品已保存");
    emit("refresh");
  } catch (e: any) {
    error.value = e.message || "保存失败，请重试";
  } finally {
    busy.value = false;
  }
}

function poolLabel(pool: string) {
  return pool === "qualification" ? "专业买家池" : "展商成交池";
}
</script>

<template>
  <div class="prize-page">
    <section class="hero carnival-rise">
      <div class="hero-intro">
        <span class="hero-icon">奖</span>
        <div>
          <h3>奖池库存</h3>
          <p>维护两奖池奖品名称、库存与概率。专业买家池按相对权重开奖：库存只限制份数；某奖售罄后，其概率按权重分给仍有库存的奖，谢谢参与比例不变。</p>
        </div>
      </div>
      <el-button type="primary" @click="openNew">新增奖品</el-button>
    </section>
    <section class="card carnival-rise delay-1">
      <el-table :data="prizes" stripe empty-text="尚未配置奖品">
        <el-table-column label="奖品" min-width="200">
          <template #default="{ row }">
            <div class="prize-cell">
              <el-image
                v-if="row.image"
                :src="row.image"
                fit="cover"
                class="prize-thumb"
              />
              <span>{{ row.name }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="所属奖池" min-width="120">
          <template #default="{ row }">{{ poolLabel(row.pool) }}</template>
        </el-table-column>
        <el-table-column prop="total" label="库存总数" width="100" />
        <el-table-column label="已中出" width="100">
          <template #default="{ row }">{{
            draws.filter((d: any) => d.prize_id === row.id).length
          }}</template>
        </el-table-column>
        <el-table-column prop="remaining" label="剩余库存" width="100" />
        <el-table-column label="操作" width="180" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button link type="primary" @click="history = row">中奖记录</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>
    <el-dialog
      v-model="dialog"
      :title="form.id ? '编辑奖品' : '新增奖品'"
      width="min(520px, 95vw)"
      append-to-body
      destroy-on-close
    >
      <el-form label-position="top" class="prize-form" @submit.prevent="save">
        <el-form-item label="奖品名称" required
          ><el-input v-model="form.name" placeholder="请输入奖品名称"
        /></el-form-item>
        <el-form-item label="奖品图片地址（选填）"
          ><el-input v-model="form.image" placeholder="HTTPS 图片地址"
        /></el-form-item>
        <el-form-item label="所属奖池">
          <el-select v-model="form.pool" :disabled="!!form.id" style="width: 100%">
            <el-option label="专业买家池" value="qualification" />
            <el-option label="展商成交池" value="transaction" />
          </el-select>
        </el-form-item>
        <el-form-item label="库存总数"
          ><el-input-number v-model="form.total" :min="0" style="width: 100%"
        /></el-form-item>
        <el-form-item v-if="form.pool === 'qualification'" label="中奖概率 %">
          <el-input-number
            v-model="form.probability"
            :min="0"
            :max="100"
            :step="0.0001"
            :precision="4"
            style="width: 100%"
          />
          <p class="field-hint">
            各奖合计不超过 100%，差额为谢谢参与。有库存时按此权重抽；售罄后该奖权重分给其他仍有库存的奖。
          </p>
        </el-form-item>
        <el-alert v-if="error" :title="error" type="error" :closable="false" />
      </el-form>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="busy" @click="save">保存奖品</el-button>
      </template>
    </el-dialog>
    <el-drawer
      :model-value="!!history"
      @close="history = null"
      :title="(history?.name || '') + ' · 中奖记录'"
      size="min(680px, 100vw)"
      append-to-body
    >
      <el-table :data="winners" empty-text="暂无中奖记录">
        <el-table-column prop="name" label="中奖人" />
        <el-table-column prop="created_at" label="中奖时间" min-width="180" />
      </el-table>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
@import "./carnival-motion.scss";
.prize-page {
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
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.hero-intro {
  display: flex;
  gap: 14px;
  align-items: center;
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
}
.card {
  padding: 18px 20px 14px;
}
.prize-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}
.prize-thumb {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  flex-shrink: 0;
}
.field-hint {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: #809287;
}
</style>