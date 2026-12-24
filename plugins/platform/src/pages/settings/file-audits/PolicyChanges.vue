<template>
  <el-popover placement="bottom-start" trigger="click" width="min(420px, calc(100vw - 32px))">
    <template #reference
      ><in-button link type="primary" class="max-w-full"
        ><span class="truncate">{{ purposes[target] ?? target }}</span
        ><span class="shrink-0"> · 查看变更</span></in-button
      ></template
    >
    <div class="changes">
      <strong>策略变更 · {{ target }}</strong>
      <div v-for="key in fields" :key="key" class="change">
        <span>{{ labels[key] }}</span>
        <span>{{ format(key, changes.before[key]) }} → {{ format(key, changes.after[key]) }}</span>
      </div>
    </div>
  </el-popover>
</template>
<script setup lang="ts">
import { computed } from "vue";
import type { Audit } from "@/models/files";
import { bytes, modes, purposes } from "../files/table";

const props = defineProps<{ target: string; changes: NonNullable<Audit["changes"]> }>();
const labels: Record<string, string> = {
  version: "模板版本",
  name: "模板名称",
  access: "访问上限",
  allowShare: "允许分享",
  allowedTypes: "文件类型",
  maxBytes: "文件大小上限",
  sizes: "缩略图规格",
  uploadTtlSeconds: "上传凭证有效期（秒）",
  multipartTtlSeconds: "分片有效期（秒）",
  shareMaxSeconds: "最长分享时长（秒）",
  retentionDays: "保留期限（天）",
  orphanDays: "解除引用后宽限期（天）",
  trashDays: "回收站保留期（天）",
};
const fields = computed(() =>
  Object.keys(labels).filter((key) => key in props.changes.before || key in props.changes.after),
);
function format(key: string, value: unknown): string {
  if (value == null) return key === "retentionDays" ? "跟随引用" : "—";
  if (key === "maxBytes") return bytes(value);
  if (key === "access") return modes[String(value)] ?? String(value);
  if (typeof value === "boolean") return value ? "是" : "否";
  if (Array.isArray(value)) return value.join("、") || "无";
  return String(value);
}
</script>
<style scoped>
.changes {
  max-height: 50vh;
  overflow: auto;
  overflow-wrap: anywhere;
}
.change {
  display: grid;
  grid-template-columns: 35% 1fr;
  gap: var(--in-space-2);
  margin-top: var(--in-space-2);
}
.change > :first-child {
  color: var(--in-text-color-secondary);
}
</style>
