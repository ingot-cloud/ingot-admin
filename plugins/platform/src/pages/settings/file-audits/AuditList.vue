<template>
  <FileListBody :class="{ nested: !!fileId }">
    <QueryError :message="error" @retry="retry" />
    <in-table
      :data="data?.items ?? []"
      :headers="headers"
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
        <in-filter-panel :active-count="Object.keys(filters).length - (fileId ? 1 : 0)">
          <el-input v-if="!fileId" v-model="file" placeholder="文件编号" clearable />
          <el-input v-model="actorId" placeholder="操作者编号" clearable />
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
      <template #requestId="{ item }"><in-copy-tag :text="item.requestId" /></template>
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
import { ref, computed, watch } from "vue";
import { Search } from "@element-plus/icons-vue";
import { useCapabilities, type TableHeaderRecord } from "@ingot/admin-core";
import { IamAction, usePlatformTenantOptions } from "@ingot/admin-common";
import { toApiInstant } from "@ingot/shared";
import { FileAuditsAPI } from "@/api/settings/files";
import { actions, time, options } from "../files/table";
import { clean, useFileQuery, permission } from "../files/useOps";
import FileListBody from "../files/components/FileListBody.vue";
import QueryError from "../files/components/QueryError.vue";
const { fileId } = defineProps<{ fileId?: string }>();
const { hasAction, contextEpoch, version, unavailable } = useCapabilities();
const tenants = usePlatformTenantOptions();
const search = ref(""),
  requestId = ref(""),
  actorId = ref(""),
  tenantId = ref(""),
  file = ref(""),
  action = ref("");
const dates = ref<Date[]>();
const stack = ref<string[]>([]);
const filters = computed(() =>
  clean({
    fileId: fileId || file.value,
    actorId: actorId.value,
    tenantId: tenantId.value,
    action: action.value,
    from: dates.value?.[0] ? toApiInstant(dates.value[0]) : undefined,
    to: dates.value?.[1] ? toApiInstant(dates.value[1]) : undefined,
  }),
);
function reset() {
  file.value = actorId.value = tenantId.value = action.value = "";
  dates.value = undefined;
}
watch([filters, requestId, contextEpoch, version, unavailable], () => (stack.value = []), {
  flush: "sync",
});
const { data, error, busy, retry } = useFileQuery(
  "audit",
  () => ({
    ...filters.value,
    requestId: requestId.value,
    cursor: stack.value[stack.value.length - 1],
    limit: 20,
  }),
  () => hasAction(permission("read", "audit")),
  FileAuditsAPI,
);
function next() {
  if (data.value?.nextCursor) stack.value.push(data.value.nextCursor);
}
const operationNames: Record<string, string> = {
  ...actions,
  PREVIEW: "授权预览",
  DOWNLOAD: "授权下载",
  CONFIGURE: "调整文件",
  UPDATE_POLICY: "调整模板",
  AUTO_TRASH: "自动回收",
  AUTO_PURGE: "自动清理",
  UPLOAD: "上传",
  STORAGE_CREATE: "新建空间",
  STORAGE_UPDATE: "更新空间",
  STORAGE_QUOTA: "调整配额",
  STORAGE_MIGRATE: "迁移空间",
  SHARE_CREATE: "创建分享",
  SHARE_REVOKE: "撤销分享",
  SHARE_DOWNLOAD: "分享取件",
};
const outcomes: Record<string, string> = {
  AUTHORIZED: "允许取件",
  COMMITTED: "已提交",
  FAILED: "失败",
  SUCCEEDED: "已完成",
  QUEUED: "等待执行",
};
const headers: TableHeaderRecord[] = [
  { prop: "occurredAt", label: "操作时间", minWidth: "166", transform: time },
  {
    prop: "action",
    label: "动作",
    minWidth: "112",
    transform: (v) => operationNames[String(v)] ?? v,
  },
  { prop: "result", label: "结果", minWidth: "102", transform: (v) => outcomes[String(v)] ?? v },
  { prop: "actorLabel", label: "操作者", minWidth: "108" },
  { prop: "reason", label: "原因", minWidth: "164", transform: (v) => v ?? "—" },
  { prop: "requestId", label: "操作号", minWidth: "210" },
  { prop: "fileId", label: "文件编号", minWidth: "188", transform: (v) => v ?? "—" },
];
</script>
<style scoped>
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
.audit-pager {
  display: flex;
  align-items: center;
  gap: var(--in-space-3);
}
</style>
