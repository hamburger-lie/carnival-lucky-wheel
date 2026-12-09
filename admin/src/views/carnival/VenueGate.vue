<script setup lang="ts">
import { onMounted, ref } from "vue";
import QRCode from "qrcode";

const props = defineProps<{ api: string; token: string }>();
const latitude = ref<number | "">("");
const longitude = ref<number | "">("");
const radius = ref<number | "">("");
const link = ref(location.hostname === "127.0.0.1" ? "http://127.0.0.1:5173/" : "");
const qr = ref("");
const address = ref("");
const day = ref("");
const error = ref("");
const busy = ref(false);

async function request(save: boolean) {
  busy.value = true;
  error.value = "";
  try {
    const response = await fetch(props.api + "/venue-gate", {
      method: save ? "POST" : "GET",
      headers: { Authorization: "Bearer " + props.token, "Content-Type": "application/json" },
      body: save ? JSON.stringify({latitude: latitude.value, longitude: longitude.value, radius: radius.value, link: link.value}) : undefined,
    });
    const raw = await response.text();
    const data = raw ? JSON.parse(raw) : null;
    if (!response.ok) throw Error(data?.message || "无法读取现场码");
    if (!data) return;
    latitude.value = data.latitude;
    longitude.value = data.longitude;
    radius.value = data.radius;
    link.value = data.link;
    const url = new URL(data.link);
    url.searchParams.set("gate", data.code);
    address.value = url.href;
    day.value = data.day;
    qr.value = await QRCode.toDataURL(address.value, {width:240, margin:4});
  } catch (e: any) { error.value = e.message; }
  finally { busy.value = false; }
}
onMounted(() => request(false));
</script>
<template>
  <details class="panel">
    <summary>场馆定位与签到二维码</summary>
    <form class="form" @submit.prevent="request(true)">
      <label>展馆中心纬度（WGS84）<input required type="number" min="-90" max="90" step="any" v-model.number="latitude"></label>
      <label>展馆中心经度（WGS84）<input required type="number" min="-180" max="180" step="any" v-model.number="longitude"></label>
      <label>签到半径（米）<input required type="number" min="1" max="5000" v-model.number="radius"></label>
      <label>买家端入口<input required type="url" v-model="link" placeholder="手机可访问的 HTTPS 地址"></label>
      <p>保存后生成当天的新码，旧码立即失效。本机地址仅供电脑联测。</p>
      <button class="primary" :disabled="busy">保存并生成今日签到码</button>
      <p v-if="error" role="alert">{{error}}</p>
    </form>
    <figure v-if="qr"><img :src="qr" alt="展馆签到二维码"><figcaption>有效日期 {{day}}（北京时间） · <a :href="address" target="_blank" rel="noopener">打开扫码入口</a></figcaption></figure>
  </details>
</template>
