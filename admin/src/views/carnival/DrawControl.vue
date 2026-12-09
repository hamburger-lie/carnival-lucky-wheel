<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{ settings: any; api: string; token: string }>();
const emit = defineEmits<{ refresh: [] }>();

const schedules = ref<{ date: string; open: string; close: string }[]>([]);
const dailyLimit = ref(5);
const start = ref("");
const end = ref("");
const busy = ref(false);
const success = ref("");
const error = ref("");

watch(
  () => props.settings,
  value => {
    if (!value) return;
    schedules.value = (value.drawSchedules || []).map((slot: any) => ({ ...slot }));
    dailyLimit.value = value.dailyLimit ?? 5;
    start.value = value.start || "";
    end.value = value.end || "";
  },
  { immediate: true, deep: true },
);

function addSlot() {
  schedules.value.push({
    date: start.value || "2027-03-10",
    open: "09:00",
    close: "17:00",
  });
}

async function save() {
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
        drawSchedules: schedules.value,
        dailyLimit: dailyLimit.value,
        start: start.value,
        end: end.value,
        simulation: false,
      }),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        Array.isArray(result.message)
          ? result.message.join("，")
          : result.message || "保存失败",
      );
    success.value = "抽奖规则已保存";
    emit("refresh");
  } catch (e: any) {
    error.value = e.message || "保存失败，请重试";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="draw-control">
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
        <span class="hero-icon">抽</span>
        <div>
          <h3>抽奖控制</h3>
          <p>配置活动开放日期、每日抽奖次数，以及分日开放时段（留空时段表则按活动日期全天开放）。</p>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h4>活动开放日期</h4>
        <p>不在该区间内时，买家端无法签到和抽奖。</p>
      </div>
      <div class="date-grid">
        <label class="field"
          >开始日期
          <el-date-picker
            v-model="start"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="开始日期"
            style="width: 100%"
          />
        </label>
        <label class="field"
          >结束日期
          <el-date-picker
            v-model="end"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="结束日期"
            style="width: 100%"
          />
        </label>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h4>每日抽奖上限</h4>
        <p>按买家、按自然日计数，两奖池合计；设为 0 表示不限制。</p>
      </div>
      <label class="field inline"
        >每人每天最多抽奖
        <el-input-number v-model="dailyLimit" :min="0" :step="1" step-strictly />
        <span class="suffix">次</span>
      </label>
    </section>

    <section class="card">
      <div class="card-head row">
        <div>
          <h4>分日开放时段</h4>
          <p>仅下列日期在对应时段内允许抽奖；不添加任何一行则按活动日期默认开放。</p>
        </div>
        <el-button @click="addSlot">＋ 添加日期</el-button>
      </div>
      <el-table :data="schedules" empty-text="未设置时段，将按活动日期开放">
        <el-table-column label="日期" min-width="160">
          <template #default="{ row }">
            <el-date-picker
              v-model="row.date"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="日期"
              style="width: 100%"
            />
          </template>
        </el-table-column>
        <el-table-column label="开始时间" width="150">
          <template #default="{ row }">
            <el-time-picker
              v-model="row.open"
              format="HH:mm"
              value-format="HH:mm"
              placeholder="开始"
              style="width: 100%"
            />
          </template>
        </el-table-column>
        <el-table-column label="结束时间" width="150">
          <template #default="{ row }">
            <el-time-picker
              v-model="row.close"
              format="HH:mm"
              value-format="HH:mm"
              placeholder="结束"
              style="width: 100%"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ $index }">
            <el-button link type="danger" @click="schedules.splice($index, 1)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-alert v-if="error" :title="error" type="error" :closable="false" class="feedback" />
    <div class="actions">
      <el-button type="primary" size="large" :loading="busy" @click="save">保存抽奖规则</el-button>
    </div>
  </div>
</template>

<style scoped>
.draw-control {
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
  color: #233c30;
}
.hero p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #809287;
  line-height: 1.6;
}
.card {
  padding: 22px 24px 18px;
}
.card-head {
  margin-bottom: 18px;
}
.card-head.row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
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
.date-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #32483c;
}
.field.inline {
  flex-direction: row;
  align-items: center;
  gap: 12px;
  font-weight: 500;
}
.suffix {
  color: #7a8f84;
  font-size: 14px;
}
.actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 4px;
}
@media (max-width: 700px) {
  .date-grid {
    grid-template-columns: 1fr;
  }
  .card-head.row {
    flex-direction: column;
  }
}
</style>