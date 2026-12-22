<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header>
      <in-page-header
        description="用途策略限定文件的访问和保留规则。修改模板时，系统会自动检查影响。"
        ><template #action><BizHelpLink view-path="platform.settings.file.policies" /></template
      ></in-page-header>
    </template>
    <FileListBody>
      <QueryError :message="error" @retry="retry" />
      <in-table
        table-id="platform-file-policies"
        row-key="id"
        :loading="busy"
        :headers="headers"
        :data="data?.items ?? []"
      >
        <template #tools-start>
          <el-input
            class="w-200px!"
            v-model="name"
            placeholder="搜索策略名称"
            clearable
            :prefix-icon="Search"
            @clear="keyword = ''"
            @keyup.enter="keyword = name.trim()"
          />
          <in-picker v-model="purpose" label="用途" :options="options(purposes, true)" />
        </template>
        <template #trashDays-header="{ item }">
          <span class="inline-flex items-center gap-1">
            {{ item.label }}
            <el-tooltip placement="top" :trigger="['hover', 'focus']">
              <template #content
                ><div class="max-w-240px">{{ trashRetentionHelp }}</div></template
              >
              <in-button link :icon="QuestionFilled" aria-label="回收站保留期说明" />
            </el-tooltip>
          </span>
        </template>
        <template #name="{ item }"
          ><in-button link @click="id = item.id">{{ item.name }}</in-button></template
        >
        <template #actions="{ item }"
          ><in-button link @click="id = item.id">{{
            canEditPolicy(item, hasAction) ? "配置" : "查看"
          }}</in-button></template
        >
      </in-table>
    </FileListBody>
    <PolicyDialog v-if="id" :id="id" :key="id" @close="id = ''" />
  </in-page-frame>
</template>
<script setup lang="ts">
import { BizHelpLink } from "@ingot/admin-common";
import { ref, watch } from "vue";
import { QuestionFilled, Search } from "@element-plus/icons-vue";
import { useCapabilities, type TableHeaderRecord } from "@ingot/admin-core";
import { PoliciesAPI } from "@/api/settings/files";
import { purposes, options, modes, bytes } from "../files/table";
import { useFileQuery, permission } from "../files/useOps";
import { canEditPolicy, trashRetentionHelp } from "./policy";
import FileListBody from "../files/components/FileListBody.vue";
import QueryError from "../files/components/QueryError.vue";
import PolicyDialog from "./PolicyDialog.vue";
const { hasAction, unavailable, version, contextEpoch } = useCapabilities();
const purpose = ref(""),
  name = ref(""),
  keyword = ref(""),
  id = ref("");
const { data, error, busy, retry } = useFileQuery(
  "policies",
  () => ({ purpose: purpose.value, keyword: keyword.value, pageSize: 100 }),
  () => hasAction(permission("read", "policy")),
  PoliciesAPI,
);
watch([contextEpoch, unavailable, version], () => (id.value = ""), { flush: "sync" });
const headers: TableHeaderRecord[] = [
  { prop: "name", label: "策略名称", minWidth: "174" },
  { prop: "purpose", label: "文件用途", minWidth: "124", transform: (v) => purposes[String(v)] },
  { prop: "access", label: "访问上限", minWidth: "104", transform: (v) => modes[String(v)] },
  { prop: "maxBytes", label: "大小上限", minWidth: "125", transform: bytes },
  { prop: "trashDays", label: "回收站保留期", minWidth: "150", transform: (v) => `${v} 天` },
  { prop: "version", label: "版本", width: "85" },
  { prop: "actions", label: "操作", width: "86", fixed: "right" },
];
</script>
