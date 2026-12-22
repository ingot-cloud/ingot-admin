<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header>
      <in-page-header
        :description="
          trash
            ? '恢复后保持停用。到期文件需通过引用核对才能永久删除。'
            : '管理授权范围内的文件、业务引用与访问期限。'
        "
        ><template #action
          ><BizHelpLink
            :view-path="
              trash ? 'platform.settings.file.trash' : 'platform.settings.files'
            " /></template
      ></in-page-header>
    </template>
    <FileListBody>
      <dl v-if="!trash && stats" class="metrics">
        <div
          v-for="[name, value] of [
            ['文件数', stats.count],
            ['占用容量', bytes(stats.bytes)],
            ['今日上传 · UTC', stats.uploadedToday],
            ['待清理', stats.pendingCleanup],
          ]"
          :key="name"
        >
          <dt>{{ name }}</dt>
          <dd>{{ value }}</dd>
        </div>
      </dl>
      <QueryError v-if="!trash" :message="statsError" @retry="reloadStats" />
      <QueryError :message="error" @retry="retry" />
      <el-alert
        v-for="id in history"
        :key="id"
        type="warning"
        :closable="false"
        :title="'待核对操作号 ' + id"
      >
        <in-button link :loading="checkingReceipt" @click="recover(id)">核对结果</in-button>
      </el-alert>
      <QueryError v-if="jobId && jobError" :message="'清理作业 · ' + jobError" @retry="reloadJob" />
      <el-alert
        v-else-if="jobId"
        :closable="false"
        show-icon
        :title="
          '清理作业 · ' + (job ? jobLabel(job) + ' ' + job.processed + '/' + job.total : '正在查询')
        "
        :type="job?.state === 'FAILED' ? 'warning' : 'info'"
      >
        <in-button link @click="reloadJob">核对进度</in-button>
      </el-alert>
      <div v-if="results.length" class="results">
        <span>已完成 {{ results.filter((x) => x.ok).length }} / {{ results.length }}</span>
        <el-tag v-for="r in results.filter((x) => !x.ok)" :key="r.fileId" type="warning"
          >{{ r.fileId }} · {{ r.errorCode }}</el-tag
        >
        <in-button link @click="results = []">收起</in-button>
      </div>
      <in-table
        ref="table"
        :data="data?.items ?? []"
        :headers="visibleColumns"
        :page-layout="compact ? 'prev, pager, next' : 'total, sizes, prev, pager, next, jumper'"
        :loading="busy"
        :page="pageInfo"
        :table-id="tableId"
        row-key="fileId"
        @selection-change="selection"
        @handle-current-change="changePage"
        @handle-size-change="changeSize"
      >
        <template #title
          >{{ trash ? "已回收的文件" : "全部文件"
          }}<span class="in-table__count">共 {{ data?.total ?? "—" }} 项</span></template
        >
        <template #tools-start>
          <el-input
            v-model="search"
            class="search-input"
            clearable
            :prefix-icon="Search"
            placeholder="搜索文件名"
            @keyup.enter="keyword = search.trim()"
            @clear="keyword = ''"
          />
          <in-filter-panel :active-count="Object.keys(filters).length - (keyword ? 1 : 0)">
            <in-page-select
              v-if="
                hasAction(permission('cross-tenant')) && hasAction(IamAction.PLATFORM_TENANT_READ)
              "
              v-model="org"
              :load-data="tenants"
              value-field="id"
              label-field="name"
              placeholder="筛选所属组织"
              clearable
            />
            <in-picker v-model="purpose" :options="options(purposes, true)" label="用途" />
            <in-picker v-model="status" :options="options(availableStates, true)" label="状态" />
            <in-picker v-model="access" :options="options(modes, true)" label="访问方式" />
            <in-picker v-model="mime" :options="options(media, true)" label="类型" />
            <in-page-select
              v-if="hasAction(permission('read', 'storage'))"
              v-model="space"
              :load-data="loadSpaces"
              value-field="id"
              label-field="name"
              :filterable="false"
              placeholder="筛选存储空间"
              clearable
            />
            <el-date-picker
              v-model="dates"
              type="datetimerange"
              start-placeholder="开始时间"
              end-placeholder="结束时间（不含）"
            />
            <template #footer><in-button @click="resetFilters">重置</in-button></template>
          </in-filter-panel>
          <in-table-column-setting
            :headers="baseColumns"
            :table-id="tableId"
            @change="columns = applyColumnSelection(baseColumns, $event)"
          />
        </template>
        <template #tools-end>
          <in-button
            v-if="selected.length && selected.every((r) => allows(r, 'configure'))"
            :disabled="selected.length > 50"
            @click="open('SET_POLICY', selected)"
            >批量调整策略</in-button
          >
          <in-button
            v-if="selected.length && selected.every((r) => allows(r, 'delete'))"
            :disabled="selected.length > 50"
            @click="open('DELETE', selected)"
            >移入回收站</in-button
          >
          <in-button
            v-if="!trash && data?.operations?.includes(permission('upload'))"
            type="primary"
            @click="upload = true"
            >上传文件</in-button
          >
        </template>
        <template #filename="{ item }">
          <div class="file-name">
            <button
              v-if="allows(item, 'detail')"
              class="link truncate"
              :title="item.filename"
              @click="detail = item.fileId"
            >
              {{ item.filename ?? "受限文件" }}
            </button>
            <span v-else class="truncate" :title="item.filename">{{
              item.filename ?? "受限文件"
            }}</span>
            <small class="truncate" :title="item.contentType">{{
              fileTypeLabel(item.contentType)
            }}</small>
          </div>
        </template>
        <template #status="{ item }"
          ><el-tag :type="item.status === 'ACTIVE' ? 'success' : 'info'">{{
            states[item.status]
          }}</el-tag>
          <in-button v-if="trash && item.cleanupJobId" link @click="jobId = item.cleanupJobId">
            清理进度
          </in-button>
        </template>
        <template #actions="{ item }">
          <div class="file-actions">
            <in-button v-if="allows(item, 'detail')" link @click="detail = item.fileId"
              >详情</in-button
            >
            <in-button v-else-if="allows(item, 'configure')" link @click="settingsId = item.fileId"
              >访问设置</in-button
            >
            <el-dropdown
              v-if="available(item).length"
              trigger="click"
              @command="open($event, [item])"
            >
              <in-button link>更多操作</in-button>
              <template #dropdown
                ><el-dropdown-menu
                  ><el-dropdown-item v-for="a of available(item)" :key="a" :command="a">{{
                    actions[a]
                  }}</el-dropdown-item></el-dropdown-menu
                ></template
              >
            </el-dropdown>
            <el-text v-else-if="item.restrictionReasons.includes('IN_USE')" type="info"
              >使用中</el-text
            >
          </div>
        </template>
      </in-table>
    </FileListBody>
    <el-drawer
      v-if="settings"
      :model-value="true"
      title="访问设置"
      size="min(520px,100%)"
      @close="settingsId = ''"
    >
      <FileSettings
        :row="settings"
        :key="settings.fileId + '-' + settings.version + '-' + settings.policyVersion"
        @done="settingsId = ''"
      />
    </el-drawer>
    <FileDrawer
      v-if="detail"
      :key="detail"
      :id="detail"
      @close="detail = ''"
      @action="(a, row) => open(a, [row])"
    />
    <ActionDialog
      v-if="intent"
      v-bind="intent"
      @busy="submitting = $event"
      @close="intent = undefined"
      @done="finish"
    />
    <UploadDialog
      v-if="upload"
      :multipart-enabled="data?.multipartEnabled === true"
      @close="upload = false"
      @done="
        upload = false;
        retry();
        reloadStatsIfNeeded();
      "
    />
    <ShareDialog v-if="recoveredShare" :id="recoveredShare" @close="recoveredShare = ''" />
  </in-page-frame>
</template>
<script setup lang="ts">
import ShareDialog from "../../file-shares/components/ShareDialog.vue";
import { computed, ref, shallowRef, watch, nextTick, onScopeDispose } from "vue";
import { useMediaQuery } from "@vueuse/core";
import { Search } from "@element-plus/icons-vue";
import {
  Message,
  refreshFileImages,
  useCapabilities,
  applyColumnSelection,
  type TableAPI,
  type PageChangeParams,
} from "@ingot/admin-core";
import { BizHelpLink, IamAction, usePlatformTenantOptions } from "@ingot/admin-common";
import { toApiInstant } from "@ingot/shared";
import { StoragesAPI, FilePageAPI, FileStatisticsAPI, CleanupJobAPI } from "@/api/settings/files";
import type { ManagedFile, FileAction, BatchResult } from "@/models/files";
import { headers, bytes, options, states, purposes, modes, actions } from "../table";
import { useFileMutation, useFileQuery, allows, permission, clean } from "../useOps";
import FileListBody from "./FileListBody.vue";
import QueryError from "./QueryError.vue";
import FileSettings from "./FileSettings.vue";
import FileDrawer from "./FileDrawer.vue";
import ActionDialog from "./ActionDialog.vue";
import UploadDialog from "./UploadDialog.vue";
const { trash } = defineProps<{ trash: boolean }>();
const { hasAction, contextEpoch, version, unavailable } = useCapabilities();
async function loadSpaces({ current: page, size: pageSize }: { current: number; size: number }) {
  const { data } = await StoragesAPI({ page, pageSize });
  return { current: page, size: pageSize, total: Number(data.total), records: data.items };
}
const read = () => hasAction(permission("read")) && (!trash || hasAction(permission("trash")));
const tableId = trash ? "platform-file-trash" : "platform-files";
const baseColumns = headers(trash);
const columns = shallowRef(baseColumns);
const compact = useMediaQuery("(max-width: 760px)");
const visibleColumns = computed(() =>
  columns.value.map((column) =>
    compact.value && column.prop === "actions" ? { ...column, width: "140" } : column,
  ),
);
const tenants = usePlatformTenantOptions();
const availableStates = Object.fromEntries(
  Object.entries(states).filter(
    ([key]) => key !== "PURGED" && trash === ["TRASHED", "PURGING"].includes(key),
  ),
);
const media: Record<string, string> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
};
function fileTypeLabel(type: string) {
  return type?.startsWith("application/") ? (media[type] ?? type) : type;
}
const search = ref(""),
  keyword = ref(""),
  purpose = ref(""),
  status = ref(""),
  access = ref(""),
  mime = ref(""),
  org = ref(""),
  space = ref("");
const dates = ref<Date[]>();
function resetFilters() {
  purpose.value = status.value = access.value = mime.value = org.value = space.value = "";
  dates.value = undefined;
}
const filters = computed(() =>
  clean({
    keyword: keyword.value,
    tenantId: org.value,
    purpose: purpose.value,
    status: status.value,
    access: access.value,
    contentType: mime.value,
    storageId: space.value,
    from: dates.value?.[0] ? toApiInstant(dates.value[0]) : undefined,
    to: dates.value?.[1] ? toApiInstant(dates.value[1]) : undefined,
  }),
);
const page = ref(1),
  size = ref(20),
  detail = ref(""),
  upload = ref(false),
  selected = ref<ManagedFile[]>([]),
  table = ref<TableAPI<ManagedFile>>();
const { data, error, busy, retry } = useFileQuery(
  "list",
  () => ({
    ...filters.value,
    page: page.value,
    pageSize: size.value,
    kind: trash ? "trash" : "files",
  }),
  read,
  ({ kind, ...q }, s) => FilePageAPI(q, kind === "trash", s),
);
const {
  data: stats,
  error: statsError,
  retry: reloadStats,
} = useFileQuery(
  "stats",
  () => filters.value,
  () => !trash && read(),
  FileStatisticsAPI,
);
const settingsId = ref("");
const settings = computed(() =>
  data.value?.items.find((item) => item.fileId === settingsId.value && allows(item, "configure")),
);
const pageInfo = computed(() => ({
  current: page.value,
  size: size.value,
  total: Number(data.value?.total ?? 0),
}));
function reloadStatsIfNeeded() {
  if (!trash && read()) void reloadStats();
}
function changePage(e: PageChangeParams) {
  page.value = e.value;
}
function changeSize(e: PageChangeParams) {
  size.value = e.value;
  page.value = 1;
}
function selection(items: ManagedFile[]) {
  selected.value = items;
}
const available = (item: ManagedFile) =>
  (Object.keys(actions) as FileAction[]).filter((a) => allows(item, a));
const results = ref<BatchResult["items"]>([]);
const submitting = ref(false);
const intent = ref<{ action: FileAction | "SET_POLICY"; rows: ManagedFile[] }>();
function open(action: FileAction | "SET_POLICY", rows: ManagedFile[]) {
  intent.value = { action, rows: [...rows] };
}
// 历史查单仅保留操作号，不能从回执判断是否涉及当前头像。
const {
  recoveredShare,
  history,
  lookup,
  busy: checkingReceipt,
} = useFileMutation(refreshFileImages);
async function recover(id: string) {
  const result = await lookup(id);
  if (result?.jobId?.startsWith("m-"))
    Message.success("请前往存储空间核对迁移任务 " + result.jobId);
  else if (result && !result.shareId) await finish(result);
}
const jobId = ref("");
function jobLabel(value: import("@/models/files").CleanupJob) {
  if (value.state === "FAILED") {
    if (value.errorCode === "CleanupBlocked") return "清理暂停，请核对引用与保留状态后重新提交";
    if (value.errorCode === "SourcePending") return "等待业务来源确认";
  }
  return jobState[value.state];
}
const jobState = {
  QUEUED: "等待核对",
  RUNNING: "处理中",
  FAILED: "未完成，将自动重试",
  SUCCEEDED: "已完成",
};
const {
  data: job,
  error: jobError,
  retry: reloadJob,
  busy: checkingJob,
} = useFileQuery(
  "job",
  () => ({ id: jobId.value }),
  () => !!jobId.value && read(),
  (q, s) => CleanupJobAPI(String(q.id), s),
);
let timer: ReturnType<typeof setTimeout> | undefined;
let attempts = 0;
watch(jobId, () => {
  clearTimeout(timer);
  attempts = 0;
});
watch(
  [job, checkingJob],
  ([value, checking]) => {
    clearTimeout(timer);
    if (checking) return;
    if (value?.state === "SUCCEEDED" || value?.errorCode === "CleanupBlocked") {
      void retry();
      return;
    }
    const delay = value?.retryAt ? Date.parse(value.retryAt) - Date.now() : 0;
    if (value && (value.state !== "FAILED" || value.retryAt) && attempts++ < 12)
      timer = setTimeout(
        () => {
          if (jobId.value && read()) void reloadJob();
        },
        Math.max(2000, delay || 0),
      );
  },
  { deep: true },
);
onScopeDispose(() => clearTimeout(timer));
async function finish(result: { jobId?: string; items?: BatchResult["items"] }) {
  detail.value = "";
  intent.value = undefined;
  jobId.value = result.jobId ?? "";
  results.value = result.items ?? [];
  await nextTick();
  table.value?.clearSelection();
  for (const row of data.value?.items ?? [])
    if (result.items?.some((i) => !i.ok && row.fileId === i.fileId))
      table.value?.toggleRowSelection(row, true);
}
watch(
  filters,
  () => {
    page.value = 1;
  },
  { flush: "sync" },
);
watch([page, size, filters], () => {
  settingsId.value = "";
  selected.value = [];
  results.value = [];
  table.value?.clearSelection();
});
watch(data, (value) => {
  if (!value) results.value = [];
  if (!settings.value) settingsId.value = "";
  if (!value?.operations?.includes(permission("upload"))) upload.value = false;
  const valid = (row: ManagedFile) =>
    value?.items.some(
      (r) =>
        r.fileId === row.fileId &&
        r.version === row.version &&
        r.policyVersion === row.policyVersion &&
        row.operations.every((code) => r.operations.includes(code)),
    );
  if (intent.value && (!value || !submitting.value) && !intent.value.rows.every(valid))
    intent.value = undefined;
  if (!selected.value.every(valid)) {
    selected.value = [];
    table.value?.clearSelection();
  }
  if (value && page.value > 1 && !value.items.length)
    page.value = Math.max(1, Math.ceil(Number(value.total) / size.value));
});
watch(
  [contextEpoch, version, unavailable],
  () => {
    detail.value = "";
    intent.value = undefined;
    submitting.value = false;
    upload.value = false;
    settingsId.value = "";
    jobId.value = "";
    results.value = [];
    selected.value = [];
    resetFilters();
    keyword.value = search.value = "";
  },
  { flush: "sync" },
);
</script>
<style scoped>
.search-input {
  width: min(200px, 34vw);
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
  gap: var(--in-space-3);
}
.metrics div {
  padding: var(--in-space-4);
  border: 1px solid var(--in-border-color-light);
  border-radius: var(--in-radius-card);
  background: var(--in-bg-color-surface);
}
dt,
small {
  color: var(--in-text-color-secondary);
  font-size: var(--in-font-size-caption);
}
dd {
  font-size: var(--in-font-size-page-title);
  font-weight: 600;
  margin: var(--in-space-1) 0 0;
  font-variant-numeric: tabular-nums;
}
.file-name,
.file-actions {
  display: flex;
  align-items: center;
  gap: var(--in-space-2);
}
.file-name small {
  flex: none;
  max-width: 45%;
}
.link {
  font: inherit;
  color: var(--in-color-primary);
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.results {
  display: flex;
  gap: var(--in-space-2);
  flex-wrap: wrap;
  max-height: 108px;
  overflow: auto;
}
@media (max-width: 760px) {
  .metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--in-space-2);
  }
  .metrics div {
    padding: var(--in-space-2);
  }
  dd {
    font-size: var(--in-font-size-section-title);
  }
}
</style>
