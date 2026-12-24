<template>
  <FileListBody :class="{ nested: !!fileId }">
    <QueryError :message="error" @retry="retry" />
    <div v-if="!fileId && retention" class="audit-retention">
      <template v-if="retention.enabled">
        在线保留 · 预览与下载授权 {{ period(retention.readDays) }} · 常规操作与分享
        {{ period(retention.operationDays) }} · 策略、存储与永久删除
        {{ period(retention.criticalDays) }}。归档后{{
          retention.archiveDays
            ? "再保留 " + period(retention.archiveDays) + "，到期自动清理"
            : "永久保留"
        }}。
      </template>
      <template v-else>自动归档与清理已暂停</template>
    </div>
    <in-table
      :data="data?.items ?? []"
      :headers="headers"
      density="compact"
      row-key="id"
      :loading="busy"
      :table-id="fileId ? 'file-history' : 'file-audits'"
    >
      <template #tools-start>
        <el-input
          v-model="search"
          placeholder="搜索操作号"
          class="w-200px!"
          clearable
          :prefix-icon="Search"
          @clear="requestId = ''"
          @keyup.enter="requestId = search.trim()"
        />
        <div v-if="hasAction(IamAction.PLATFORM_MEMBER_READ)" class="w-200px">
          <BizAuditMemberFilter
            :member-id="actorId"
            :load-members="loadPlatformMemberOptions"
            @change="actorId = $event"
          />
        </div>
        <in-filter-panel :active-count="Object.keys(filters).length">
          <el-input v-if="!fileId" v-model="file" placeholder="文件编号" clearable />
          <in-page-select
            v-if="
              hasAction(permission('cross-tenant')) && hasAction(IamAction.PLATFORM_TENANT_READ)
            "
            v-model="tenantId"
            :load-data="tenants"
            value-field="id"
            label-field="name"
            placeholder="选择组织"
            clearable
          />
          <in-picker v-model="action" label="动作" :options="options(operationNames, true)" />
          <el-date-picker
            v-model="dates"
            type="datetimerange"
            start-placeholder="开始时间"
            end-placeholder="结束时间（不含）"
          />
          <template #footer><in-button @click="reset">重置</in-button></template>
        </in-filter-panel>
      </template>
      <template #actorLabel="{ item }">
        <BizAuditActor :name="item.actorLabel || '—'" :member-id="item.actorId" />
      </template>
      <template #targetId="{ item }">
        <PolicyChanges
          v-if="item.changes && item.targetId && hasAction(permission('read', 'policy'))"
          :target="item.targetId"
          :changes="item.changes"
        />
        <span
          v-else-if="item.action.startsWith('STORAGE_') && hasAction(permission('read', 'storage'))"
          >{{ item.targetId || "—" }}</span
        >
        <span v-else>{{ item.fileId || "—" }}</span>
      </template>
      <template #requestId="{ item }">
        <el-tooltip
          v-if="item.requestId"
          :content="item.requestId"
          :show-after="300"
          placement="top"
        >
          <in-copy-tag
            :text="item.requestId"
            role="button"
            tabindex="0"
            :aria-label="'复制操作号 ' + item.requestId"
            @keydown.enter.prevent="$event.currentTarget.click()"
            @keydown.space.prevent="$event.currentTarget.click()"
            >{{ shortRequestId(item.requestId) }}</in-copy-tag
          >
        </el-tooltip>
        <span v-else>—</span>
      </template>
      <template #pagination>
        <in-cursor-pager v-bind="pager" />
      </template>
    </in-table>
  </FileListBody>
</template>
<script setup lang="ts">
import { ref, computed } from "vue";
import { Search } from "@element-plus/icons-vue";
import { useAuditPage } from "./useAuditPage";
import { useCapabilities, type TableHeaderRecord } from "@ingot/admin-core";
import { loadPlatformMemberOptions } from "../../iam/personnel/iamMemberOptions";
import {
  BizAuditActor,
  BizAuditMemberFilter,
  IamAction,
  usePlatformTenantOptions,
} from "@ingot/admin-common";
import { toApiInstant } from "@ingot/shared";
import { FileAuditsAPI } from "@/api/settings/files";
import { operationNames, outcomes } from "./operations";
import { time, options } from "../files/table";
import { clean, permission } from "../files/useOps";
import FileListBody from "../files/components/FileListBody.vue";
import PolicyChanges from "./PolicyChanges.vue";
import QueryError from "../files/components/QueryError.vue";
const { fileId } = defineProps<{ fileId?: string }>();
const { hasAction } = useCapabilities();
const tenants = usePlatformTenantOptions();
const search = ref(""),
  requestId = ref(""),
  actorId = ref<string>(),
  tenantId = ref(""),
  file = ref(""),
  action = ref("");
const dates = ref<Date[]>();

const filters = computed(() =>
  clean({
    fileId: fileId ? undefined : file.value,
    tenantId: tenantId.value,
    action: action.value,
    from: dates.value?.[0] ? toApiInstant(dates.value[0]) : undefined,
    to: dates.value?.[1] ? toApiInstant(dates.value[1]) : undefined,
  }),
);
function reset() {
  file.value = tenantId.value = action.value = "";
  dates.value = undefined;
}
const shortRequestId = (id: string) => (id.length > 16 ? id.slice(0, 8) + "…" + id.slice(-4) : id);
const { data, error, busy, retry, pager } = useAuditPage(
  "audit",
  () => ({
    ...filters.value,
    fileId: fileId || file.value,
    actorId: hasAction(IamAction.PLATFORM_MEMBER_READ) ? actorId.value : undefined,
    requestId: requestId.value,
  }),
  () => hasAction(permission("read", "audit")),
  FileAuditsAPI,
);
const retention = computed(() => data.value?.retention);
const period = (days: number) => (days === 0 ? "永久" : days + " 天");
const columns: TableHeaderRecord[] = [
  { prop: "occurredAt", label: "操作时间", minWidth: "188", transform: time },
  {
    prop: "action",
    label: "动作",
    minWidth: "104",
    transform: (v) => operationNames[String(v)] ?? v,
  },
  { prop: "result", label: "结果", minWidth: "84", transform: (v) => outcomes[String(v)] ?? v },
  { prop: "actorLabel", label: "操作者", minWidth: "128" },
  ...(!fileId ? [{ prop: "targetId", label: "操作对象", minWidth: "164" }] : []),
  { prop: "reason", label: "原因", minWidth: "136", transform: (v) => v ?? "—" },
  { prop: "requestId", label: "操作号", minWidth: "164" },
];
const headers = columns.map((column) => ({
  ...column,
  showOverflowTooltip: column.prop !== "actorLabel" && column.prop !== "requestId",
}));
</script>
<style scoped>
.audit-retention {
  line-height: var(--in-line-height-body);
  color: var(--in-text-color-secondary);
  font-size: 13px;
}
.file-list-body.nested {
  padding: 0;
}
.nested :deep(.el-table__empty-block) {
  container-type: size;
}
.nested :deep(.el-empty) {
  --el-empty-padding: 0;
  --el-empty-image-width: clamp(0px, 100cqh - 64px, 140px);
  --el-empty-description-margin-top: var(--in-space-2);
  line-height: var(--in-line-height-body);
}
</style>
