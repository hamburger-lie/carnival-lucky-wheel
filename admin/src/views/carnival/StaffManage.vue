<script setup lang="ts">
import { ref } from "vue";

const props = defineProps<{ staff: any[]; api: string; token: string }>();
const emit = defineEmits<{ refresh: []; notice: [message: string] }>();

const form = ref({ name: "", phone: "", password: "", role: "reviewer" });
const busy = ref(false);
const error = ref("");

async function createAccount() {
  if (busy.value) return;
  error.value = "";
  if (!form.value.name.trim() || !/^1\d{10}$/.test(form.value.phone) || form.value.password.length < 8) {
    error.value = "请填写姓名、11 位手机号，以及至少 8 位初始密码";
    return;
  }
  busy.value = true;
  try {
    const response = await fetch(props.api + "/staff", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + props.token,
      },
      body: JSON.stringify(form.value),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        Array.isArray(result.message) ? result.message.join("，") : result.message || "创建失败",
      );
    form.value.password = "";
    emit("notice", "账号已创建");
    emit("refresh");
  } catch (e: any) {
    error.value = e.message || "创建失败，请重试";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="staff-page">
    <section class="hero carnival-rise">
      <div class="hero-intro">
        <span class="hero-icon">权</span>
        <div>
          <h3>登录与权限</h3>
          <p>为审核与运营创建后台账号。操作员可审核与导出，管理员拥有全部模块权限。</p>
        </div>
      </div>
    </section>
    <section class="card carnival-rise delay-1">
      <div class="card-head row">
        <div>
          <h4>新增后台账号</h4>
          <p>创建后请通过手机号和密码登录本系统。</p>
        </div>
      </div>
      <el-form label-position="top" class="staff-form" @submit.prevent="createAccount">
        <div class="form-grid">
          <el-form-item label="姓名"
            ><el-input v-model="form.name" placeholder="真实姓名或岗位称呼"
          /></el-form-item>
          <el-form-item label="手机号"
            ><el-input v-model="form.phone" placeholder="11 位手机号"
          /></el-form-item>
          <el-form-item label="初始密码"
            ><el-input
              v-model="form.password"
              type="password"
              autocomplete="new-password"
              placeholder="至少 8 位"
          /></el-form-item>
          <el-form-item label="岗位">
            <el-select v-model="form.role" style="width: 100%">
              <el-option label="操作员（审核与导出）" value="reviewer" />
              <el-option label="管理员" value="admin" />
            </el-select>
          </el-form-item>
        </div>
        <el-alert v-if="error" :title="error" type="error" :closable="false" />
        <el-button type="primary" :loading="busy" native-type="submit">创建账号</el-button>
      </el-form>
    </section>
    <section class="card carnival-rise delay-2">
      <div class="card-head">
        <h4>已有账号 <span class="count">{{ staff.length }}</span></h4>
      </div>
      <el-table :data="staff" stripe empty-text="暂无后台账号">
        <el-table-column prop="name" label="姓名" min-width="120" />
        <el-table-column prop="phone" label="手机号" min-width="140" />
        <el-table-column label="岗位" width="140">
          <template #default="{ row }">{{ row.role === "admin" ? "管理员" : "操作员" }}</template>
        </el-table-column>
      </el-table>
    </section>
  </div>
</template>

<style scoped lang="scss">
@import "./carnival-motion.scss";
.staff-page {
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
.hero h3,
.card-head h4 {
  margin: 0;
  font-size: 17px;
  color: #233c30;
}
.hero p,
.card-head p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #809287;
}
.card {
  padding: 22px 24px 18px;
}
.card-head.row {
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
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
@media (max-width: 720px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>