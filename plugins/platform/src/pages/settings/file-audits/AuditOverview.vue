<template>
  <FileListBody>
    <QueryError :message="error" @retry="retry" />
    <in-table
      :data="rows"
      :headers="headers"
      density="compact"
      show-overflow-tooltip
      row-key="key"
      :loading="busy"
      table-id="audit-overview"
    >
      <template #actor="{ item }">
        <BizAuditActor :name="item.actor" :member-id="item.actorId" />
      </template>
      <template #pagination>
        <in-cursor-pager v-bind="pager" />
      </template>
    </in-table>
  </FileListBody>
</template>
<script setup lang="ts">
import { computed } from "vue";
import { useAuditPage } from "./useAuditPage";
import { useCapabilities, type TableHeaderRecord } from "@ingot/admin-core";
import { IamAction, AUDIT_CHANGE_LABELS, BizAuditActor } from "@ingot/admin-common";
import { AuditOverviewAPI } from "@/api/settings/files";
import { time } from "../files/table";
import { permission } from "../files/useOps";
import FileListBody from "../files/components/FileListBody.vue";
import QueryError from "../files/components/QueryError.vue";
import { operationNames, outcomes } from "./operations";

const { hasAction } = useCapabilities();
const { data, error, busy, retry, pager } = useAuditPage(
  "audit-overview",
  () => ({}),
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
const headers: TableHeaderRecord[] = [
  { prop: "occurredAt", label: "操作时间", minWidth: "188", transform: time },
  { prop: "source", label: "来源", minWidth: "100" },
  { prop: "action", label: "动作", minWidth: "120" },
  { prop: "result", label: "结果", minWidth: "100" },
  { prop: "actor", label: "操作者", minWidth: "120" },
  { prop: "target", label: "操作对象", minWidth: "210" },
];
</script>
