<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { PaletteItem } from "./carnival-ops";

const props = defineProps<{
  open: boolean;
  items: PaletteItem[];
}>();

const emit = defineEmits<{ "update:open": [value: boolean]; run: [] }>();

const query = ref("");
const active = ref(0);
const inputRef = ref<HTMLInputElement>();

const filtered = computed(() => {
  const term = query.value.trim().toLowerCase();
  if (!term) return props.items.slice(0, 24);
  return props.items
    .filter(item => {
      const hay = `${item.label} ${item.hint || ""} ${item.keywords || ""}`.toLowerCase();
      return term.split(/\s+/).every(part => hay.includes(part));
    })
    .slice(0, 40);
});

const grouped = computed(() => {
  const map = new Map<string, PaletteItem[]>();
  for (const item of filtered.value) {
    const list = map.get(item.group) || [];
    list.push(item);
    map.set(item.group, list);
  }
  return [...map.entries()];
});

watch(
  () => props.open,
  async open => {
    if (open) {
      query.value = "";
      active.value = 0;
      await nextTick();
      inputRef.value?.focus();
    }
  },
);

watch(query, () => {
  active.value = 0;
});

function close() {
  emit("update:open", false);
}

function choose(item: PaletteItem) {
  item.run();
  emit("run");
  close();
}

function onKeydown(event: KeyboardEvent) {
  const list = filtered.value;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    active.value = Math.min(active.value + 1, Math.max(0, list.length - 1));
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    active.value = Math.max(active.value - 1, 0);
  } else if (event.key === "Enter" && list[active.value]) {
    event.preventDefault();
    choose(list[active.value]);
  } else if (event.key === "Escape") {
    close();
  }
}

function flatIndex(groupIndex: number, rowIndex: number) {
  let index = 0;
  for (let g = 0; g < groupIndex; g++) index += grouped.value[g][1].length;
  return index + rowIndex;
}
</script>

<template>
  <el-dialog
    :model-value="open"
    class="carnival-palette"
    width="min(520px, 94vw)"
    :show-close="false"
    append-to-body
    @close="close"
  >
    <input
      ref="inputRef"
      v-model="query"
      class="palette-input"
      placeholder="跳转页面、搜人名/手机/展商…（↑↓ 选择，Enter 执行）"
      @keydown="onKeydown"
    />
    <div class="palette-body">
      <template v-if="grouped.length">
        <section v-for="([group, rows], gi) in grouped" :key="group">
          <header>{{ group }}</header>
          <button
            v-for="(item, ri) in rows"
            :key="item.id"
            type="button"
            :class="{ active: flatIndex(gi, ri) === active }"
            @click="choose(item)"
            @mouseenter="active = flatIndex(gi, ri)"
          >
            <span>{{ item.label }}</span>
            <small v-if="item.hint">{{ item.hint }}</small>
          </button>
        </section>
      </template>
      <p v-else class="empty">没有匹配项，换个关键词试试</p>
    </div>
    <p class="palette-foot">Ctrl+K 打开 · R 刷新 · Esc 关闭</p>
  </el-dialog>
</template>

<style scoped>
.palette-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #d5e3da;
  border-radius: 10px;
  padding: 12px 14px;
  font-size: 15px;
  outline: none;
}
.palette-input:focus {
  border-color: #3d8b6c;
  box-shadow: 0 0 0 2px #3d8b6c22;
}
.palette-body {
  margin-top: 12px;
  max-height: min(52vh, 420px);
  overflow: auto;
}
.palette-body header {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #8aa095;
  margin: 10px 0 6px;
  text-transform: uppercase;
}
.palette-body button {
  display: flex;
  width: 100%;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  border: 0;
  background: transparent;
  padding: 10px 12px;
  border-radius: 8px;
  text-align: left;
  cursor: pointer;
  font-size: 14px;
  color: #243d31;
}
.palette-body button small {
  color: #7d9489;
  font-size: 12px;
  flex-shrink: 0;
}
.palette-body button:hover,
.palette-body button.active {
  background: #edf5f0;
}
.empty {
  color: #8fa499;
  font-size: 13px;
  text-align: center;
  padding: 24px 0;
}
.palette-foot {
  margin: 12px 0 0;
  font-size: 11px;
  color: #a0afa6;
  text-align: center;
}
:deep(.carnival-palette .el-dialog__header) {
  display: none;
}
:deep(.carnival-palette .el-dialog__body) {
  padding: 16px 18px 14px;
}
</style>