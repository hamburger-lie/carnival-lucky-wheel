<script setup lang="ts">
import { computed, ref } from "vue";

const props = defineProps<{ prizes: any[]; draws: any[]; rates: any[]; api: string; token: string }>();
const emit = defineEmits<{ refresh: []; notice: [message: string] }>();

const dialog = ref(false);
const history = ref<any>(null);
const busy = ref(false);
const error = ref("");
const readingImage = ref(false);
const imageInput = ref<HTMLInputElement | null>(null);

function defaultImage(name: string) {
  if (/iPhone/i.test(name)) return "/prizes/carnival-phone.svg";
  if (/平板/.test(name)) return "/prizes/carnival-tablet.svg";
  if (/AirPods/i.test(name)) return "/prizes/carnival-airpods.svg";
  if (/Pocket/i.test(name)) return "/prizes/carnival-pocket.svg";
  return "/prizes/carnival-bundle.svg";
}

async function selectImage(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  error.value = "";
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
    error.value = "请选择 2MB 以内的 PNG、JPG 或 WebP 图片";
    return;
  }
  readingImage.value = true;
  try {
    form.value.image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("图片读取失败，请重试"));
      reader.readAsDataURL(file);
    });
  } catch (cause: any) {
    error.value = cause.message;
  } finally {
    readingImage.value = false;
  }
}

const prizeRows = computed(() =>
  ["qualification", "transaction"].flatMap(pool =>
    props.prizes.filter(prize => prize.pool === pool),
  ),
);

const winners = computed(() =>
  props.draws.filter((d: any) => d.prize_id === history.value?.id),
);

function probabilityFor(id: number) {
  return (props.rates?.find(rate => rate.prize_id === id)?.basis_points || 0) / 10000;
}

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
    probability: probabilityFor(p.id),
    image: p.image || "",
    description: p.description || "",
    prize_date: p.prize_date?.slice(0, 10) || "",
  };
  dialog.value = true;
}

async function save() {
  if (busy.value || readingImage.value) return;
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
          <p>专业买家池按奖项配置概率，展商成交池的奖项共享每日 1 个中奖名额。</p>
        </div>
      </div>
      <el-button type="primary" @click="openNew">新增奖品</el-button>
    </section>
    <section class="card carnival-rise delay-1">
      <el-table :data="prizeRows" stripe empty-text="尚未配置奖品">
        <el-table-column label="奖品图片" width="100">
          <template #default="{ row }">
            <el-image :src="row.image || defaultImage(row.name)" :preview-src-list="[row.image || defaultImage(row.name)]" preview-teleported fit="contain" class="prize-thumb" />
          </template>
        </el-table-column>
        <el-table-column label="奖品" min-width="200">
          <template #default="{ row }">
            <div class="prize-cell">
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
        <el-table-column label="中奖概率" min-width="120">
          <template #default="{ row }">
            {{ row.pool === "qualification" ? `${probabilityFor(row.id)}%` : "共享每日名额" }}
          </template>
        </el-table-column>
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
        <el-form-item label="奖品图片">
          <div class="image-editor">
            <el-image :src="form.image || defaultImage(form.name)" fit="contain" class="image-preview" />
            <div>
              <input ref="imageInput" type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="上传奖品图片" @change="selectImage" />
              <el-button :loading="readingImage" :disabled="busy" @click="imageInput?.click()">上传图片</el-button>
              <el-button v-if="form.image" link @click="form.image = ''">恢复默认图</el-button>
              <p>PNG、JPG、WebP，最大 2MB；保存后同步到买家转盘。</p>
            </div>
          </div>
          <el-input v-if="!form.image.startsWith('data:')" v-model="form.image" placeholder="也可填写 HTTPS 图片地址" />
        </el-form-item>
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
        </el-form-item>
        <el-alert v-if="error" :title="error" type="error" :closable="false" />
      </el-form>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="busy" :disabled="readingImage" @click="save">保存奖品</el-button>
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
.image-editor { display: flex; align-items: center; gap: 16px; width: 100%; margin-bottom: 10px; }
.image-preview { flex: 0 0 84px; width: 84px; height: 84px; border: 1px solid #e0e9e2; border-radius: 12px; background: #f7faf8; }
.image-editor p { margin: 8px 0 0; color: #809287; font-size: 12px; line-height: 1.5; }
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
</style>
