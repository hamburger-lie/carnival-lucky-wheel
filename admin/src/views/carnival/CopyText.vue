<script setup lang="ts">
import { inject } from "vue";

const props = defineProps<{ text: string; masked?: boolean; title?: string }>();
const copy = inject<(t: string, l?: string) => void>("carnivalCopy")!;

function display() {
  const raw = String(props.text || "");
  if (!props.masked) return raw;
  return raw.replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
}

function onClick() {
  copy(props.text, "已复制");
}
</script>

<template>
  <span
    class="copy-text"
    role="button"
    tabindex="0"
    :title="title || '点击复制'"
    @click.stop="onClick"
    @keydown.enter.prevent="onClick"
  >
    <slot>{{ display() }}</slot>
  </span>
</template>

<style scoped>
.copy-text {
  cursor: copy;
  border-bottom: 1px dashed transparent;
}
.copy-text:hover {
  border-bottom-color: #9bb5a8;
}
</style>