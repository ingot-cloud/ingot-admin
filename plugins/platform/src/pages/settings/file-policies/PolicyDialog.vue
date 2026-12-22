<template>
  <el-drawer
    :model-value="true"
    size="min(760px,100%)"
    title="用途策略"
    header-class="mb-0!"
    body-class="flex min-h-0 flex-col overflow-hidden! p-0!"
    :close-on-click-modal="false"
    @close="emit('close')"
  >
    <div v-if="error" class="p-5">
      <QueryError :message="error" @retry="retry" />
    </div>
    <section v-if="row" class="policy-summary">
      <h3>{{ purposes[row.purpose] }} · 模板版本 {{ row.version }}</h3>
      <div v-if="!editable" class="flex items-center gap-2">
        <el-tag type="info" size="small" class="shrink-0">只读</el-tag>
        <el-text>修改需具备「调整全域文件策略」权限，请联系平台管理员核对角色授权。</el-text>
      </div>
      <el-alert
        type="info"
        :closable="false"
        :title="
          '用途允许 ' +
          row.limits.accessModes.map((v) => modes[v]).join('、') +
          '。大小上限 ' +
          bytes(row.limits.maxBytes) +
          '。图片最高 5 MiB，公开资源仍需单独发布。延长保留期会保护既有文件，缩短或清空不会解除已有保留锁。'
        "
      />
    </section>
    <in-form-content
      v-if="row && form"
      class="policy-fields"
      role="region"
      aria-label="策略表单"
      tabindex="0"
    >
      <el-form label-position="top" :disabled="!editable || busy || !!pending">
        <div class="grid-fields">
          <el-form-item label="模板名称"
            ><el-input v-model="form.name" placeholder="输入模板名称" maxlength="200"
          /></el-form-item>
          <el-form-item label="访问上限"
            ><in-select
              v-model="form.access"
              :options="choices(row.limits.accessModes, modes)"
              placeholder="选择访问上限"
          /></el-form-item>
          <el-form-item label="允许的文件类型" class="wide"
            ><in-select
              v-model="form.allowedTypes"
              multiple
              :options="choices(row.limits.allowedTypes)"
              placeholder="选择至少一种文件类型"
          /></el-form-item>
          <el-form-item label="文件大小上限">
            <PolicySizeInput
              v-model="form.maxBytes"
              :limit="row.limits.maxBytes"
              :editable="editable && !busy && !pending"
            />
          </el-form-item>
          <el-form-item label="上传凭证有效期（秒）"
            ><el-input-number
              v-model="form.uploadTtlSeconds"
              :min="1"
              :max="row.limits.maxUploadTtlSeconds"
              :precision="0"
              placeholder="填写凭证时长"
          /></el-form-item>
          <el-form-item
            v-if="
              row.limits.maxMultipartTtlSeconds &&
              ['BUSINESS_ATTACHMENT', 'PUBLIC_RESOURCE'].includes(row.purpose)
            "
            label="分片有效期（秒）"
          >
            <el-input-number
              v-model="form.multipartTtlSeconds"
              :min="1"
              :max="row.limits.maxMultipartTtlSeconds"
              :precision="0"
              placeholder="默认 86400"
            />
          </el-form-item>
          <el-form-item v-if="row.limits.sizes.length" label="允许的缩略图规格" class="wide"
            ><in-select
              v-model="form.sizes"
              multiple
              :options="choices(row.limits.sizes, { SMALL: '小图', MEDIUM: '中图', LARGE: '大图' })"
              placeholder="不提供派生预览"
          /></el-form-item>
          <el-form-item label="允许分享"
            ><el-switch
              v-model="form.allowShare"
              :disabled="!row.limits.canShare || form.access !== 'SHARED'"
            /><el-text v-if="!row.limits.canShare" type="info"
              >此用途禁止分享</el-text
            ></el-form-item
          >
          <el-form-item label="最长分享时长（秒）"
            ><el-input-number
              v-model="form.shareMaxSeconds"
              :disabled="!form.allowShare"
              :min="0"
              :max="row.limits.maxShareSeconds"
              :precision="0"
              placeholder="禁止分享时为零"
          /></el-form-item>
        </div>
        <h3>保留与回收</h3>
        <div class="grid-fields">
          <el-form-item label="保留期限（天）"
            ><el-input-number
              v-model="form.retentionDays"
              :min="1"
              :max="row.limits.maxRetentionDays"
              placeholder="跟随引用"
              :precision="0"
            /><in-button link @click="form.retentionDays = null">跟随引用</in-button></el-form-item
          >
          <el-form-item label="解除引用后宽限期（天）"
            ><el-input-number
              v-model="form.orphanDays"
              :min="1"
              :max="3650"
              :precision="0"
              placeholder="填写宽限天数"
          /></el-form-item>
          <el-form-item label="回收站保留期（天）"
            ><el-input-number
              v-model="form.trashDays"
              :min="1"
              :max="3650"
              :precision="0"
              placeholder="填写保留天数"
            />
            <el-text class="mt-1 w-full" type="info" size="small">{{ trashRetentionHelp }}</el-text>
          </el-form-item>
        </div>
        <el-form-item v-if="editable" label="调整原因" required
          ><el-input v-model="reason" placeholder="填写本次调整原因" maxlength="200"
        /></el-form-item>
      </el-form>
      <el-alert v-if="pending" :title="'待核对操作号 ' + pending" :closable="false"
        ><in-button @click="check">核对结果</in-button></el-alert
      >
    </in-form-content>
    <div v-if="draft" role="status" class="policy-feedback">
      <template v-if="failure">
        <el-text type="danger">{{ failure }}</el-text>
        <in-button link type="primary" @click="retryPreview">重试</in-button>
      </template>
      <template v-else-if="impact">
        <el-text v-if="impact.conflicts.length" type="warning">{{ conflictMessage }}</el-text>
        <el-text v-else>
          影响 {{ impact.affectedFiles }} 个文件、{{ impact.affectedShares }} 个分享。{{
            reason.trim() ? "" : "请填写调整原因。"
          }}
        </el-text>
      </template>
      <el-text v-else>正在检查策略影响…</el-text>
    </div>
    <template #footer>
      <div :class="{ 'dev-actions': dev }">
        <in-button @click="emit('close')">{{ editable && !pending ? "取消" : "关闭" }}</in-button>
        <in-button
          v-if="editable && !pending"
          type="primary"
          :loading="busy"
          :disabled="!canSave"
          @click="save"
          >保存策略</in-button
        >
      </div>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { useCapabilities } from "@ingot/admin-core";
import { PolicyAPI, SavePolicyAPI } from "@/api/settings/files";
import type { PolicyFields } from "@/models/files";
import { purposes, modes, bytes, reasons } from "../files/table";
import { useFileMutation, useFileQuery, permission, policyDraft } from "../files/useOps";
import { canEditPolicy, trashRetentionHelp } from "./policy";
import { usePolicyPreview } from "./usePolicyPreview";
import PolicySizeInput from "./PolicySizeInput.vue";
import QueryError from "../files/components/QueryError.vue";
const dev = import.meta.env.DEV;
const { id } = defineProps<{ id: string }>();
const emit = defineEmits<{ close: [] }>();
const { hasAction } = useCapabilities();
const {
  data: row,
  error,
  retry,
} = useFileQuery(
  "policy",
  () => ({ id }),
  () => hasAction(permission("read", "policy")),
  (_, s) => PolicyAPI(id, s),
);
const { run, pending, reconcile, busy } = useFileMutation();
const editable = computed(() => canEditPolicy(row.value, hasAction));
const choices = (values: string[], labels: Record<string, string> = {}) =>
  values.map((value) => ({ value, label: labels[value] ?? value }));
const form = ref<Omit<PolicyFields, "maxBytes"> & { maxBytes?: number }>();
const reason = ref("");
watch(
  row,
  (v) => {
    if (!v) {
      form.value = undefined;
      return;
    }
    form.value = {
      name: v.name,
      access: v.access,
      allowShare: v.allowShare,
      allowedTypes: [...v.allowedTypes],
      maxBytes: v.maxBytes,
      sizes: [...v.sizes],
      uploadTtlSeconds: v.uploadTtlSeconds,
      multipartTtlSeconds: v.multipartTtlSeconds,
      shareMaxSeconds: v.shareMaxSeconds,
      retentionDays: v.retentionDays,
      orphanDays: v.orphanDays,
      trashDays: v.trashDays,
    };
  },
  { immediate: true },
);
watch(
  () => form.value?.access,
  (access) => {
    if (form.value && access !== "SHARED") form.value.allowShare = false;
  },
);
watch(
  () => form.value?.allowShare,
  (allowed) => {
    if (form.value && !allowed) form.value.shareMaxSeconds = 0;
  },
);
const draft = computed(() => {
  const value = form.value;
  if (
    !row.value ||
    !editable.value ||
    busy.value ||
    pending.value ||
    !value?.name.trim() ||
    value.maxBytes === undefined ||
    !value.allowedTypes.length
  )
    return;
  const delta = policyDraft(row.value, { ...value, maxBytes: value.maxBytes });
  return Object.keys(delta).length > 1 ? delta : undefined;
});
const { impact, failure, retryPreview } = usePolicyPreview(id, draft);
const conflictMessage = computed(() =>
  impact.value?.conflicts
    .map((code) =>
      code === "SOURCE_LIMIT"
        ? "已有文件不符合新策略的类型或大小限制，请调整策略。"
        : (reasons[code] ?? code),
    )
    .join("、"),
);
const canSave = computed(
  () => !!draft.value && !!impact.value && !impact.value.conflicts.length && !!reason.value.trim(),
);
async function save() {
  const result = impact.value,
    delta = draft.value;
  if (!canSave.value || !result || !delta) return;
  if (Date.parse(result.expiresAt) <= Date.now()) return retryPreview();
  if (
    await run((key) =>
      SavePolicyAPI(
        id,
        { ...delta, previewId: result.previewId, reason: reason.value.trim() },
        key,
      ),
    )
  )
    emit("close");
}
async function check() {
  if (await reconcile()) emit("close");
}
</script>
<style scoped>
.policy-summary {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: var(--in-space-3);
  padding: var(--in-space-4) var(--in-space-5) var(--in-space-3);
}
.policy-summary .el-alert {
  --el-alert-bg-color: var(--in-bg-color-muted);
  --el-color-info: var(--in-text-color-secondary);
}
.policy-fields {
  flex: 1;
  min-height: 0;
  padding-top: var(--in-space-2);
  overflow-y: auto;
  overscroll-behavior: contain;
  outline-offset: -2px;
}
.policy-feedback {
  padding: var(--in-space-2) var(--in-space-5);
  background: var(--in-bg-color-muted);
  overflow-wrap: anywhere;
}
/* 避开本地开发工具在右下角和底部中央的悬浮按钮。 */
.dev-actions {
  padding-inline-end: calc(2 * var(--in-space-5));
}
@media (max-width: 760px) {
  .dev-actions {
    padding-inline-end: 0;
    padding-bottom: calc(2 * var(--in-space-5));
  }
}
h3 {
  margin: 0;
  font-size: var(--in-font-size-section-title);
}
.policy-fields h3 {
  margin-bottom: var(--in-space-4);
}
.grid-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(235px, 100%), 1fr));
  gap: 0 var(--in-space-4);
}
.wide {
  grid-column: 1/-1;
}
</style>
