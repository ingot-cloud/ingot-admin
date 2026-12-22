<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header>
      <in-page-header description="容量按可见文件统计。连接与凭据由部署环境维护。"
        ><template #action><BizHelpLink view-path="platform.settings.file.storages" /></template
      ></in-page-header>
    </template>
    <FileListBody>
      <QueryError :message="error" @retry="retry" />
      <el-alert
        v-for="id in history"
        :key="id"
        type="warning"
        :closable="false"
        :title="'待核对操作号 ' + id"
      >
        <in-button link :loading="checking" @click="check(id)">核对结果</in-button>
      </el-alert>
      <in-table
        :data="data?.items ?? []"
        :loading="busy"
        :headers="visibleHeaders"
        table-id="platform-file-storages"
        row-key="id"
        :page="pager.info(data?.total)"
        :page-layout="compact ? 'prev, pager, next' : 'total, sizes, prev, pager, next, jumper'"
        @handle-current-change="pager.current"
        @handle-size-change="pager.resize"
      >
        <template #tools-start>
          <in-picker v-model="status" label="状态" :options="options(states, true)" />
        </template>
        <template #tools-end>
          <MigrationJob v-if="migratable" :job="job" />
          <in-button v-if="canCreate" type="primary" @click="open('create')">新建空间</in-button>
        </template>
        <template #status="{ item }"
          ><el-tag :type="item.status === 'ACTIVE' ? 'success' : 'info'">{{
            statusLabel(item)
          }}</el-tag></template
        >
        <template #actions="{ item }">
          <in-button v-if="can(item, 'read')" link @click="open('quota', item)">配额</in-button>
          <in-button v-if="canMigrate(item)" link @click="open('migrate', item)">迁移</in-button>
          <in-button v-if="can(item, 'update')" link @click="open('edit', item)">编辑</in-button>
        </template>
      </in-table>
    </FileListBody>
    <StorageEditor v-if="dialog === 'create' || dialog === 'edit'" :row="selected" @close="close" />
    <MigrationDialog
      v-if="dialog === 'migrate' && selected"
      :row="selected"
      @close="close"
      @submitted="submitted"
    />
    <QuotaDrawer v-if="dialog === 'quota' && selected" :row="selected" @close="close" />
    <ShareDialog v-if="recoveredShare" :id="recoveredShare" @close="recoveredShare = ''" />
  </in-page-frame>
</template>
<script setup lang="ts">
import { BizHelpLink } from "@ingot/admin-common";
import ShareDialog from "../file-shares/components/ShareDialog.vue";
import { computed, ref, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import { useCapabilities } from "@ingot/admin-core";
import { StoragesAPI } from "@/api/settings/files";
import type { Storage } from "@/models/files";
import { options } from "../files/table";
import { permission, useFileQuery, useFileMutation } from "../files/useOps";
import FileListBody from "../files/components/FileListBody.vue";
import QueryError from "../files/components/QueryError.vue";
import MigrationJob from "./components/MigrationJob.vue";
import MigrationDialog from "./components/MigrationDialog.vue";
import StorageEditor from "./components/StorageEditor.vue";
import QuotaDrawer from "./components/QuotaDrawer.vue";
import { headers, states } from "./table";
import { usePager, useStorageRights } from "./useOps";

const { hasAction, contextEpoch, version, unavailable } = useCapabilities();
const can = useStorageRights();
const { recoveredShare, history, lookup, busy: checking } = useFileMutation();
const compact = useMediaQuery("(max-width: 760px)");
const pager = usePager();
const status = ref("");
watch(status, pager.reset);
const { data, error, busy, retry } = useFileQuery(
  "storage",
  () => ({ ...pager.params.value, status: status.value }),
  () => hasAction(permission("read", "storage")),
  StoragesAPI,
);
pager.track(() => data.value?.total);
const statusLabel = (item: Storage) => states[item.status];
const canMigrate = (item: Storage) => item.status === "DRAINING" && can(item, "migrate");
const visibleHeaders = computed(() =>
  data.value?.items.some((item) => can(item, "read") || can(item, "update") || canMigrate(item))
    ? headers
    : headers.filter((column) => column.prop !== "actions"),
);
const canCreate = computed(() => data.value?.items.some((item) => can(item, "create")));
// 停止调度后仍可查原任务。发起迁移还须服务端对该行下发动作。
const migratable = computed(
  () =>
    !unavailable.value &&
    hasAction(permission("read", "storage")) &&
    hasAction(permission("migrate", "storage")),
);
const job = ref("");
function submitted(id: string) {
  job.value = id;
  close();
}
async function check(key: string) {
  const result = await lookup(key);
  if (result?.jobId?.startsWith("m-")) submitted(result.jobId);
}
type Panel = "migrate" | "create" | "edit" | "quota";
const dialog = ref<Panel>();
const target = ref("");
const selected = computed(() => data.value?.items.find((row) => row.id === target.value));
function open(panel: Panel, row?: Storage) {
  target.value = row?.id ?? "";
  dialog.value = panel;
}
function close() {
  dialog.value = undefined;
  target.value = "";
}
watch(
  [contextEpoch, version, unavailable],
  () => {
    job.value = "";
    close();
  },
  { flush: "sync" },
);
watch([selected, canCreate], () => {
  if (dialog.value === "migrate" && !can(selected.value, "migrate")) close();
  if (dialog.value === "create" && !canCreate.value) close();
  if (dialog.value === "edit" && !can(selected.value, "update")) close();
  if (dialog.value === "quota" && !can(selected.value, "read")) close();
});
</script>
