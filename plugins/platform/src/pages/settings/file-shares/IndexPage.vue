<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header>
      <in-page-header description="在文件详情的引用关系中创建分享。链接仅在创建时显示一次。"
        ><template #action><BizHelpLink view-path="platform.settings.file.shares" /></template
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
        <in-button link :loading="checking" @click="lookup(id)">核对结果</in-button>
      </el-alert>
      <in-table
        :data="data?.items ?? []"
        :loading="busy"
        :headers="headers"
        table-id="platform-file-shares"
        row-key="id"
        :page="pager.info(data?.total)"
        :page-layout="compact ? 'prev, pager, next' : 'total, sizes, prev, pager, next, jumper'"
        @handle-current-change="pager.current"
        @handle-size-change="pager.resize"
      >
        <template #tools-start>
          <el-input
            v-model="fileId"
            placeholder="文件编号"
            maxlength="36"
            clearable
            class="max-w-54"
          />
          <in-picker v-model="state" label="状态" :options="options(states, true)" />
          <el-date-picker
            v-model="dates"
            type="datetimerange"
            start-placeholder="创建时间"
            end-placeholder="结束时间（不含）"
          />
        </template>
        <template #state="{ item }">{{ label(item) }}</template>
        <template #actions="{ item }"
          ><in-button v-if="canRevoke(item)" link type="danger" @click="target = item.id"
            >撤销</in-button
          ></template
        >
      </in-table>
    </FileListBody>
    <ShareDialog v-if="selected && canRevoke(selected)" :row="selected" @close="target = ''" />
    <ShareDialog v-if="recoveredShare" :id="recoveredShare" @close="recoveredShare = ''" />
  </in-page-frame>
</template>
<script setup lang="ts">
import { BizHelpLink } from "@ingot/admin-common";
import { computed, ref, watch } from "vue";
import { useMediaQuery, refDebounced } from "@vueuse/core";
import { toApiInstant } from "@ingot/shared";
import { useCapabilities, type FileShare } from "@ingot/admin-core";
import { FileSharesAPI } from "@/api/settings/files";
import { options } from "../files/table";
import { allows, permission, useFileQuery, useFileMutation } from "../files/useOps";
import FileListBody from "../files/components/FileListBody.vue";
import QueryError from "../files/components/QueryError.vue";
import ShareDialog from "./components/ShareDialog.vue";
import { headers, states } from "./table";
import { usePager } from "../file-storages/useOps";

const { hasAction, contextEpoch, version, unavailable } = useCapabilities();
const { history, lookup, busy: checking, recoveredShare } = useFileMutation();
const compact = useMediaQuery("(max-width: 760px)");
const pager = usePager();
const state = ref(""),
  fileId = ref(""),
  dates = ref<Date[]>(),
  target = ref("");
const file = refDebounced(fileId, 300);
watch([state, file, dates], pager.reset);
const { data, error, busy, retry } = useFileQuery(
  "shares",
  () => ({
    ...pager.params.value,
    state: state.value,
    fileId: file.value.trim(),
    from: dates.value?.[0] ? toApiInstant(dates.value[0]) : undefined,
    to: dates.value?.[1] ? toApiInstant(dates.value[1]) : undefined,
  }),
  () => hasAction(permission("read", "share")),
  FileSharesAPI,
);
pager.track(() => data.value?.total);
const label = (row: FileShare) => states[row.state];
const canRevoke = (row: FileShare) => row.state === "ACTIVE" && allows(row, "revoke", "share");
const selected = computed(() => data.value?.items.find((row) => row.id === target.value));
watch(selected, (row) => {
  if (!row) target.value = "";
});
watch(
  [contextEpoch, version, unavailable],
  () => {
    target.value = "";
  },
  { flush: "sync" },
);
</script>
