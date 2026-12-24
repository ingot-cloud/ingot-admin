<template>
  <FileListBody>
    <QueryError :message="error" @retry="retry" />
    <in-table
      :data="rows"
      :headers="headers"
      row-key="key"
      :loading="busy"
      table-id="audit-overview"
    >
      <template #pagination>
        <nav class="audit-pager" aria-label="分页">
          <in-button :disabled="busy || !stack.length" @click="stack.pop()">上一页</in-button>
          <span>第 {{ stack.length + 1 }} 页</span>
          <in-button :disabled="busy || !data?.nextCursor" @click="next">下一页</in-button>
        </nav>
      </template>
    </in-table>
  </FileListBody>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useCapabilities, type TableHeaderRecord } from "@ingot/admin-core";
import { IamAction, AUDIT_CHANGE_LABELS } from "@ingot/admin-common";
import { AuditOverviewAPI } from "@/api/settings/files";
import { time } from "../files/table";
import { useFileQuery, permission } from "../files/useOps";
import FileListBody from "../files/components/FileListBody.vue";
import QueryError from "../files/components/QueryError.vue";
import { operationNames, outcomes } from "./operations";

const { hasAction, contextEpoch, version, unavailable } = useCapabilities();
const stack = ref<string[]>([]);
watch([contextEpoch, version, unavailable], () => (stack.value = []), { flush: "sync" });
const { data, error, busy, retry } = useFileQuery(
  "audit-overview",
  () => ({ cursor: stack.value[stack.value.length - 1], limit: 20 }),
  () => hasAction(permission("read", "audit")) && hasAction(IamAction.PLATFORM_AUDIT_READ),
  AuditOverviewAPI,
);
const iamActions: Record<string, string> = AUDIT_CHANGE_LABELS;
const rows = computed(
  () =>
    data.value?.items.map((item) => ({
      ...item,
      key: item.source + "-" + item.id,
      source: item.source === "IAM" ? "平台治理" : "文件中心",
      action: (item.source === "IAM" ? iamActions : operationNames)[item.action] ?? item.action,
      result: outcomes[item.result] ?? item.result,
    })) ?? [],
);
function next() {
  if (data.value?.nextCursor) stack.value.push(data.value.nextCursor);
}
const headers: TableHeaderRecord[] = [
  { prop: "occurredAt", label: "操作时间", minWidth: "166", transform: time },
  { prop: "source", label: "来源", minWidth: "100" },
  { prop: "action", label: "动作", minWidth: "120" },
  { prop: "result", label: "结果", minWidth: "100" },
  { prop: "actor", label: "操作者", minWidth: "120" },
  { prop: "target", label: "操作对象", minWidth: "210" },
];
</script>
<style scoped>
.audit-pager {
  display: flex;
  align-items: center;
  gap: var(--in-space-3);
}
</style>
