<template>
  <span class="key-identifier">
    <code>{{ value }}</code>
    <in-button
      link
      type="primary"
      :aria-label="`复制${label}`"
      :title="`复制${label}`"
      @click="copy(value)"
    >
      <el-icon><Check v-if="copied" /><CopyDocument v-else /></el-icon>
    </in-button>
  </span>
</template>

<script setup lang="ts">
import { useClipboard } from "@vueuse/core";
import { Check, CopyDocument } from "@element-plus/icons-vue";

defineProps<{ value: string; label: string }>();
const { copy, copied } = useClipboard({ legacy: true });
</script>

<style scoped lang="postcss">
.key-identifier {
  display: inline-flex;
  align-items: center;
  gap: var(--in-space-1);
  max-width: 100%;
  vertical-align: middle;
  & code {
    overflow-wrap: anywhere;
    white-space: normal;
    font-size: 13px;
    user-select: all;
  }
}
</style>
