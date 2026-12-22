<template>
  <div class="flex w-full min-w-0 items-center gap-3">
    <in-button
      type="primary"
      plain
      native-type="button"
      class="shrink-0"
      :icon="FolderOpened"
      :disabled="disabled"
      @click="input?.click()"
    >
      {{ file ? "重新选择" : "选择文件" }}
    </in-button>
    <input ref="input" hidden type="file" :accept="accept" :disabled="disabled" @change="pick" />
    <span class="flex min-w-0 items-center gap-2" role="status">
      <template v-if="file">
        <span class="truncate text-[var(--in-text-color)]" :title="file.name">{{ file.name }}</span>
        <span class="shrink-0 text-[var(--in-text-color-secondary)]">{{ bytes(file.size) }}</span>
      </template>
      <span v-else class="text-[var(--in-text-color-secondary)]">未选择文件</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { FolderOpened } from "@element-plus/icons-vue";
import { bytes } from "../table";

defineProps<{ file?: File; accept: string; disabled: boolean }>();
const emit = defineEmits<{ change: [file: File] }>();
const input = ref<HTMLInputElement>();

function pick(event: Event) {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  // 文件由父组件持有，清空原生控件后可以再次选择同一个文件。
  target.value = "";
  if (file) emit("change", file);
}
</script>
