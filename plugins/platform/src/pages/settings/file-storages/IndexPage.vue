<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header
      ><in-page-header
        description="查看受管空间及可见文件的占用容量。空间连接与凭据由部署环境维护。"
    /></template>
    <QueryError :message="error" @retry="retry" />
    <in-table
      :data="data?.items ?? []"
      :loading="busy"
      :headers="headers"
      table-id="platform-file-storages"
      row-key="id"
    >
      <template #tools-start
        ><in-picker v-model="status" label="状态" :options="options(states, true)"
      /></template>
      <template #status="{ item }"
        ><el-tag>{{ states[item.status] }}</el-tag></template
      >
    </in-table>
  </in-page-frame>
</template>
<script setup lang="ts">
import { ref } from "vue";
import { useCapabilities, type TableHeaderRecord } from "@ingot/admin-core";
import { StoragesAPI } from "@/api/settings/files";
import { bytes, options } from "../files/table";
import { permission, useFileQuery } from "../files/useOps";
import QueryError from "../files/components/QueryError.vue";
const { hasAction } = useCapabilities();
const states: Record<string, string> = {
  ACTIVE: "使用中",
  DRAINING: "停止写入",
  DISABLED: "已停用",
};
const status = ref("");
const { data, error, busy, retry } = useFileQuery(
  "storage",
  () => ({ status: status.value }),
  () => hasAction(permission("read", "storage")),
  StoragesAPI,
);
const headers: TableHeaderRecord[] = [
  { prop: "name", label: "空间名称", minWidth: "176" },
  { prop: "driver", label: "存储驱动", minWidth: "140" },
  { prop: "configRef", label: "配置别名", minWidth: "144" },
  { prop: "status", label: "状态", minWidth: "108" },
  { prop: "usedBytes", label: "已使用", minWidth: "145", transform: bytes },
  {
    prop: "quotaBytes",
    label: "容量上限",
    minWidth: "154",
    transform: (v) => (v ? bytes(v) : "未设置"),
  },
];
</script>
