<template>
  <el-dialog
    :model-value="true"
    :title="title"
    width="min(480px,94vw)"
    :close-on-click-modal="false"
    :show-close="!busy && !pending"
    :close-on-press-escape="!busy && !pending"
    @close="emit('close')"
  >
    <p class="subject">
      {{
        rows.length === 1 ? (rows[0]?.filename ?? "受限文件") : "已选择 " + rows.length + " 个文件"
      }}
    </p>
    <el-alert v-if="warning" :title="warning" :closable="false" show-icon type="warning" />
    <el-form label-position="top" @submit.prevent="isToggle && submit()">
      <el-form-item v-if="batchPolicy" label="目标策略">
        <in-select
          v-model="policyId"
          placeholder="选择同用途策略"
          :options="policies?.items.map((p) => ({ label: p.name, value: p.id })) ?? []"
        />
        <el-text v-if="mixed" type="warning">请仅选择同一用途的文件</el-text>
      </el-form-item>
      <el-form-item label="操作原因" required
        ><el-input
          v-model="reason"
          :disabled="!!pending"
          placeholder="请说明原因，勿填写凭证或敏感信息"
          maxlength="200"
          show-word-limit
      /></el-form-item>
      <el-form-item v-if="action === 'PURGE'" label="请输入“永久删除”确认" required
        ><el-input v-model="confirm" placeholder="永久删除"
      /></el-form-item>
    </el-form>
    <el-alert v-if="pending" type="warning" :closable="false" :title="'待核对操作号 ' + pending" />
    <template #footer>
      <in-button :disabled="busy" @click="emit('close')">{{ pending ? "关闭" : "取消" }}</in-button>
      <in-button v-if="pending" :loading="busy" @click="lookup">核对结果</in-button>
      <in-button
        v-else
        :type="action === 'PURGE' || action === 'DELETE' ? 'danger' : 'primary'"
        :disabled="!valid"
        :loading="busy"
        @click="submit"
        >{{ isToggle ? "确认" + title : title }}</in-button
      >
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Message, refreshFileImages, useCapabilities } from "@ingot/admin-core";
import { FileActionAPI, FileBatchAPI, PoliciesAPI } from "@/api/settings/files";
import type { ManagedFile, FileAction, BatchResult } from "@/models/files";
import { actions } from "../table";
import { useFileMutation, useFileQuery, permission } from "../useOps";
const { action, rows } = defineProps<{ action: FileAction | "SET_POLICY"; rows: ManagedFile[] }>();
const emit = defineEmits<{
  busy: [value: boolean];
  close: [];
  done: [result: { jobId?: string; items?: BatchResult["items"] }];
}>();
const batchPolicy = action === "SET_POLICY";
const isToggle = action === "ENABLE" || action === "DISABLE";
const title = action === "SET_POLICY" ? "批量调整策略" : actions[action];
const warning = {
  DISABLE: "停用后将无法读取文件，已发布的地址失效。已有业务引用会保留。",
  DELETE: "仍被业务引用的文件不能移入回收站。",
  RESTORE: "恢复后保持停用，不会恢复原有公开链接。",
  PURGE: "永久删除无法撤销。服务会再次核对引用与保留期限。",
  PUBLISH: "发布后，任何持有该地址的人都可以访问文件。",
  UNPUBLISH: "当前公开地址将立即失效。",
  ENABLE: "启用后，仍在访问时段内且有权限的用户可以重新读取文件。原公开地址不会恢复。",
  SET_POLICY: "整体替换所选文件的策略，原公开地址可能失效。",
}[action];
const reason = ref(""),
  confirm = ref(""),
  policyId = ref("");
const { run, busy, pending, reconcile } = useFileMutation((source) => {
  if (!isToggle) return;
  if (source === "submit") Message.success("文件已" + title);
  refreshFileImages();
});
watch(busy, (value) => emit("busy", value), { flush: "sync" });
const { hasAction } = useCapabilities();
const mixed = rows.some((r) => r.purpose !== rows[0]?.purpose);
const { data: policies } = useFileQuery(
  "choices",
  () => ({ purpose: rows[0]?.purpose, pageSize: 100 }),
  () => batchPolicy && !mixed && hasAction(permission("read", "policy")),
  PoliciesAPI,
);
const target = computed(() => policies.value?.items.find((p) => p.id === policyId.value));
const valid = computed(
  () =>
    !!reason.value.trim() &&
    (!batchPolicy || !!target.value) &&
    (action !== "PURGE" || confirm.value === "永久删除"),
);
async function lookup() {
  const status = await reconcile();
  if (status) emit("done", status);
}
async function submit() {
  const first = rows[0];
  if (!valid.value || !first || busy.value || pending.value) return;
  if (action === "SET_POLICY" || rows.length > 1) {
    const result = await run((key) =>
      FileBatchAPI(
        {
          action: batchPolicy ? "SET_POLICY" : "DELETE",
          reason: reason.value.trim(),
          items: rows.map((r) => ({
            fileId: r.fileId,
            expectedVersion: r.version,
            ...(batchPolicy ? { expectedPolicyVersion: r.policyVersion } : {}),
          })),
          ...(target.value
            ? { policyId: target.value.id, targetPolicyVersion: target.value.version }
            : {}),
        },
        key,
      ),
    );
    if (result) emit("done", result);
  } else {
    const op = action;
    const result = await run(async (key) => {
      const response = await FileActionAPI(
        first.fileId,
        {
          action: op,
          reason: reason.value.trim(),
          expectedVersion: first.version,
          expectedPolicyVersion: first.policyVersion,
          ...(op === "PURGE" ? { confirmation: confirm.value } : {}),
        },
        key,
      );
      if (isToggle) {
        const expected = op === "ENABLE" ? "ACTIVE" : "DISABLED";
        if (response.data?.fileId !== first.fileId || response.data.status !== expected)
          throw new Error("文件状态回执不匹配");
      }
      return response;
    });
    if (result) emit("done", result);
  }
}
</script>
<style scoped>
.subject {
  overflow-wrap: anywhere;
}
.el-form {
  margin-top: 16px;
}
</style>
