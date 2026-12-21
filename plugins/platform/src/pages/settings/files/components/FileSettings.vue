<template>
  <p>实际访问方式为 {{ modes[row.effectiveAccess] }}。文件覆盖只能收紧用途与来源限制。</p>
  <el-alert
    v-if="row.effectiveAccess === 'PUBLIC'"
    type="warning"
    :closable="false"
    title="改为私有或收紧访问时间会立即作废公开地址。放宽限制不会恢复旧地址。"
  />
  <el-form label-position="top" :disabled="!edit || busy || !!pending">
    <el-form-item :label="'用途策略 · 版本 ' + row.policyVersion"
      ><in-select
        v-model="policyId"
        placeholder="选择同用途策略"
        :disabled="!policies"
        :options="choices"
    /></el-form-item>
    <el-form-item label="文件访问覆盖"
      ><in-select v-model="mode" placeholder="继承用途策略" :options="modeOptions"
    /></el-form-item>
    <el-form-item label="起始时间覆盖"
      ><el-date-picker
        type="datetime"
        placeholder="未设置，继承来源与策略"
        :model-value="parseInstantDate(start)"
        @update:model-value="(v) => (start = v ? toApiInstant(v) : undefined)"
    /></el-form-item>
    <el-form-item label="截止时间覆盖"
      ><el-date-picker
        type="datetime"
        placeholder="未设置，继承来源与策略"
        :model-value="parseInstantDate(end)"
        @update:model-value="(v) => (end = v ? toApiInstant(v) : undefined)"
    /></el-form-item>
    <el-form-item v-if="edit" label="调整原因" required
      ><el-input v-model="reason" placeholder="请填写调整原因" maxlength="200"
    /></el-form-item>
  </el-form>
  <el-alert v-if="pending" :title="'操作号 ' + pending" type="warning" :closable="false"
    ><in-button @click="reconcile">核对结果</in-button></el-alert
  >
  <in-button v-else-if="edit" type="primary" :disabled="!valid" :loading="busy" @click="save"
    >保存设置</in-button
  >
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { parseInstantDate, toApiInstant } from "@ingot/shared";
import { useCapabilities } from "@ingot/admin-core";
import type { ManagedFile } from "@/models/files";
import { FileSettingsAPI, PoliciesAPI } from "@/api/settings/files";
import { allows, permission, fileDraft, useFileMutation, useFileQuery } from "../useOps";
import { modes } from "../table";
const { row } = defineProps<{ row: ManagedFile }>();
const emit = defineEmits<{ done: [] }>();
const { hasAction } = useCapabilities();
const edit = computed(() => allows(row, "configure"));
const { data: policies } = useFileQuery(
  "choices",
  () => ({ purpose: row.purpose, pageSize: 100 }),
  () => edit.value && hasAction(permission("read", "policy")),
  PoliciesAPI,
);
const choices = computed(
  () =>
    policies.value?.items.map((p) => ({ label: p.name, value: p.id })) ?? [
      { label: row.policyId, value: row.policyId },
    ],
);
const policyId = ref(row.policyId),
  mode = ref(row.overrides.access ?? "INHERIT"),
  start = ref(row.overrides.accessibleFrom),
  end = ref(row.overrides.accessibleUntil),
  reason = ref("");
const target = computed(() => policies.value?.items.find((p) => p.id === policyId.value));
const modeOptions = computed(() => [
  { value: "INHERIT", label: "继承用途策略" },
  { value: "PRIVATE", label: "私有" },
  ...((target.value?.access === "SHARED" && target.value.allowShare) ||
  row.overrides.access === "SHARED"
    ? [{ value: "SHARED", label: "允许分享" }]
    : []),
]);
const { run, pending, busy, reconcile } = useFileMutation(() => emit("done"));
const draft = computed(() =>
  fileDraft(
    row,
    {
      access: mode.value === "PRIVATE" || mode.value === "SHARED" ? mode.value : null,
      accessibleFrom: start.value,
      accessibleUntil: end.value,
    },
    reason.value.trim(),
    target.value,
  ),
);
const valid = computed(
  () =>
    reason.value.trim() &&
    Object.keys(draft.value).length > 3 &&
    (!start.value || !end.value || Date.parse(start.value) < Date.parse(end.value)),
);
async function save() {
  if (valid.value) await run((key) => FileSettingsAPI(row.fileId, draft.value, key));
}
</script>
