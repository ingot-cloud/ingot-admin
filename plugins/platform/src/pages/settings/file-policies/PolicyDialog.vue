<template>
  <el-drawer
    :model-value="true"
    size="min(760px,100%)"
    title="用途策略"
    :close-on-click-modal="false"
    @close="emit('close')"
  >
    <QueryError :message="error" @retry="retry" />
    <in-form-content v-if="row && form">
      <el-form label-position="top" :disabled="!editable || busy || !!pending">
        <h3>{{ purposes[row.purpose] }} · 模板版本 {{ row.version }}</h3>
        <div v-if="!editable" class="mb-3 flex items-center gap-2">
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
          <el-form-item label="大小上限（字节）"
            ><el-input-number
              v-model="form.maxBytes"
              :min="1"
              :max="row.limits.maxBytes"
              :precision="0"
              placeholder="填写大小上限"
          /></el-form-item>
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
        <el-form-item v-if="editable" label="调整原因"
          ><el-input v-model="reason" placeholder="填写本次调整原因" maxlength="200"
        /></el-form-item>
      </el-form>
      <el-alert
        v-if="impact"
        :type="impact.conflicts.length ? 'warning' : 'info'"
        :closable="false"
        :title="
          '影响 ' +
          impact.affectedFiles +
          ' 个文件、' +
          impact.affectedShares +
          ' 个分享，截至 ' +
          time(impact.expiresAt)
        "
      >
        {{ impact.conflicts.map((x) => reasons[x] ?? x).join("、") }}
      </el-alert>
      <el-alert v-if="pending" :title="'待核对操作号 ' + pending" :closable="false"
        ><in-button @click="check">核对结果</in-button></el-alert
      >
    </in-form-content>
    <template #footer>
      <in-button @click="emit('close')">关闭</in-button>
      <template v-if="editable && !pending">
        <in-button :loading="checking" :disabled="!changed || busy" @click="preview"
          >预览影响</in-button
        >
        <in-button
          type="primary"
          :loading="busy"
          :disabled="!impact || !!impact.conflicts.length || !reason.trim()"
          @click="save"
          >保存策略</in-button
        >
      </template>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, computed, watch, onScopeDispose } from "vue";
import { Message, useCapabilities } from "@ingot/admin-core";
import { PolicyAPI, PreviewPolicyAPI, SavePolicyAPI } from "@/api/settings/files";
import type { PolicyFields, Impact } from "@/models/files";
import { purposes, modes, bytes, time, reasons } from "../files/table";
import { useFileMutation, useFileQuery, permission, policyDraft } from "../files/useOps";
import { canEditPolicy, trashRetentionHelp } from "./policy";
import QueryError from "../files/components/QueryError.vue";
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
const form = ref<PolicyFields>(),
  reason = ref(""),
  impact = ref<Impact>(),
  checking = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let verify: AbortController | undefined;
function clear() {
  clearTimeout(timer);
  verify?.abort();
  impact.value = undefined;
  checking.value = false;
}
onScopeDispose(clear);
watch(
  row,
  (v) => {
    clear();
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
watch([form, editable], clear, { deep: true, flush: "sync" });
const draft = computed(() =>
  row.value && form.value ? policyDraft(row.value, form.value) : undefined,
);
const changed = computed(
  () => draft.value && Object.keys(draft.value).length > 1 && form.value?.allowedTypes.length,
);
async function preview() {
  clear();
  if (!draft.value || !editable.value || !changed.value) return;
  const c = new AbortController();
  verify = c;
  checking.value = true;
  try {
    const result = (await PreviewPolicyAPI(id, draft.value, c.signal)).data;
    const remaining = Date.parse(result.expiresAt) - Date.now();
    if (c.signal.aborted || !(remaining > 0)) return;
    impact.value = result;
    timer = setTimeout(clear, remaining);
  } catch {
    if (!c.signal.aborted) Message.warning("无法预览，请核对策略限制和当前权限");
  } finally {
    if (!c.signal.aborted) checking.value = false;
  }
}
async function save() {
  const result = impact.value,
    delta = draft.value;
  if (
    !result ||
    !delta ||
    !editable.value ||
    result.conflicts.length ||
    !(Date.parse(result.expiresAt) > Date.now())
  )
    return clear();
  clear();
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
.grid-fields {
  margin-top: 18px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(235px, 100%), 1fr));
  gap: 0 16px;
}
.wide {
  grid-column: 1/-1;
}
</style>
