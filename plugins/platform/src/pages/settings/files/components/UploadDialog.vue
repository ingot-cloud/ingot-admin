<template>
  <el-dialog
    title="上传平台文件"
    :model-value="true"
    width="min(520px,94vw)"
    :close-on-click-modal="false"
    :show-close="!busy && !partBusy"
    :close-on-press-escape="!busy && !partBusy"
    @close="close"
  >
    <el-radio-group
      v-if="canUseMultipart && !attempt"
      v-model="parts"
      :disabled="busy || partBusy"
      class="mb-3"
    >
      <el-radio-button :value="false">普通上传</el-radio-button>
      <el-radio-button :value="true">分片与续传</el-radio-button>
    </el-radio-group>
    <MultipartPanel
      v-if="parts && sessions"
      :rows="sessions.items"
      :total="Number(sessions.total)"
      :page="page"
      :choices="choices"
      @busy="partBusy = $event"
      @reload="refreshParts"
      @page="page = $event"
      @done="emit('done')"
    />
    <el-text v-else-if="parts">正在加载未完成的上传…</el-text>
    <div v-show="!parts">
      <el-form label-position="top">
        <el-form-item label="用途与策略">
          <in-select
            v-model="policy"
            placeholder="默认业务附件"
            :options="choices"
            :disabled="!!attempt"
          />
        </el-form-item>
        <el-form-item label="本地文件">
          <UploadFilePicker
            :file="file"
            accept=".pdf,.xlsx,image/png,image/jpeg,image/webp"
            :disabled="!!attempt"
            @change="select"
          />
        </el-form-item>
      </el-form>
      <el-text
        >图片最大 5 MiB，PDF 和 XLSX 最大 64 MiB。所有新文件默认私有，公开资源需另行发布。</el-text
      >
      <el-progress v-if="attempt" :percentage="percent" />
      <el-alert v-if="note" type="warning" :title="note" :closable="false" />
    </div>
    <template #footer
      ><in-button v-if="!parts" :disabled="busy" @click="close">关闭</in-button>
      <in-button v-if="attempt?.paused" :disabled="busy" @click="cancelUpload">取消原单</in-button>
      <in-button v-if="!parts" type="primary" :loading="busy" :disabled="!file" @click="save">{{
        attempt ? "核对并续办" : "上传"
      }}</in-button></template
    >
  </el-dialog>
</template>
<script setup lang="ts">
import MultipartPanel from "./MultipartPanel.vue";
import UploadFilePicker from "./UploadFilePicker.vue";
import { watch, ref, shallowRef, triggerRef, computed, onScopeDispose } from "vue";
import {
  MultipartListAPI,
  type MultipartPage,
  ImageUpload,
  fileWriteDeclined,
  Message,
  useCapabilities,
  isApiError,
  UploadRejected,
} from "@ingot/admin-core";
import { PoliciesAPI } from "@/api/settings/files";
import { useFileQuery, permission } from "../useOps";
const props = defineProps<{ multipartEnabled: boolean }>();
const emit = defineEmits<{ close: []; done: [] }>();
const { hasAction } = useCapabilities();
const multipartClosed = ref(false);
const canUseMultipart = computed(
  () => props.multipartEnabled && !multipartClosed.value && hasAction(permission("upload")),
);
const parts = ref(false),
  partBusy = ref(false),
  page = ref(1);
const {
  data: sessions,
  retry: refreshParts,
  error: loadError,
} = useFileQuery<Pick<MultipartPage, "items" | "total" | "multipartEnabled">>(
  "multipart",
  () => ({ page: page.value }),
  () => canUseMultipart.value && parts.value,
  async (q, signal) => {
    try {
      return await MultipartListAPI(Number(q.page), signal);
    } catch (e) {
      // 滚动升级时，旧 File 实例仍用 ObjectNotFound 表示分片列表已关闭。
      if (!isApiError(e) || e.status !== 404 || e.code !== "ObjectNotFound") throw e;
      return { data: { multipartEnabled: false, items: [], total: "0" } };
    }
  },
);
watch([sessions, loadError], ([value, error]) => {
  if (value?.multipartEnabled === false) multipartClosed.value = true;
  if (error || multipartClosed.value) {
    parts.value = false;
    partBusy.value = false;
  }
});
const { data } = useFileQuery(
  "policies",
  () => ({ pageSize: 100 }),
  () => hasAction(permission("read", "policy")),
  PoliciesAPI,
);
const choices = computed(() => [
  ...(!data.value ? [{ label: "默认业务附件", value: "" }] : []),
  ...(data.value?.items
    .filter((x) => ["PUBLIC_RESOURCE", "BUSINESS_ATTACHMENT"].includes(x.purpose))
    .map((p) => ({ label: p.name, value: p.id === "BUSINESS_ATTACHMENT" ? "" : p.id })) ?? []),
]);
const policy = ref(""),
  percent = ref(0),
  file = shallowRef<File>(),
  attempt = shallowRef<ImageUpload>(),
  busy = ref(false),
  note = ref("");
let active = true;
onScopeDispose(() => {
  active = false;
});
function select(selected: File) {
  file.value = selected;
  note.value = "";
}
function close() {
  if (!busy.value && !partBusy.value) emit("close");
}
async function cancelUpload() {
  const op = attempt.value;
  if (busy.value || !op?.uploadId) return;
  busy.value = true;
  try {
    await op.cancel();
    if (!active) return;
    attempt.value = undefined;
    percent.value = 0;
    note.value = "原上传单已取消。";
  } catch (e) {
    note.value = fileWriteDeclined(e) ? "已保留原上传单。" : "取消结果待核对，请核对原单。";
  } finally {
    triggerRef(attempt);
    busy.value = false;
  }
}
async function save() {
  if (busy.value || !file.value) return;
  busy.value = true;
  const f = file.value,
    prior = attempt.value;
  const op = prior ?? new ImageUpload(policy.value || undefined);
  attempt.value = op;
  try {
    const upload = await (prior
      ? op.resume()
      : op.start(
          f,
          "platform-file-upload",
          undefined,
          (n) => (percent.value = Math.min(100, Math.round((100 * n) / f.size))),
        ));
    if (!active || upload.state !== "BOUND" || !upload.fileId) return;
    Message.success("文件已上传");
    emit("done");
  } catch (e) {
    if (!prior && !op.uploadId && fileWriteDeclined(e, true)) {
      attempt.value = undefined;
      percent.value = 0;
      note.value = "已取消上传，未创建上传单。";
    } else if (op.uploadId && fileWriteDeclined(e)) {
      note.value = "已暂停上传。可核对并续办原单，或取消原单后重新选择。";
    } else if (
      e instanceof UploadRejected ||
      (isApiError(e) && e.status && [400, 403, 410, 413, 415].includes(e.status))
    ) {
      attempt.value = undefined;
      note.value = "上传被拒绝，请核对权限、文件类型及大小。";
    } else if (!prior && e instanceof Error && e.message.startsWith("不支持的文件")) {
      attempt.value = undefined;
      note.value = e.message;
    } else if (isApiError(e) && e.status === 429) {
      note.value = "上传繁忙，请稍后使用原文件核对并续办。";
    } else note.value = "上传结果待核对。请使用原文件续办，避免重复上传。";
  } finally {
    triggerRef(attempt);
    busy.value = false;
  }
}
</script>
