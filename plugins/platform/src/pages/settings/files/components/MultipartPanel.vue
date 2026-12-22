<template>
  <section class="flex flex-col gap-3 min-w-0">
    <el-text>PDF、XLSX 按 8 MiB 分片。重开后选择原文件，已核验的分片会自动跳过。</el-text>
    <div class="flex gap-2 items-center">
      <strong>我的未完成上传</strong
      ><in-button link :disabled="busy" @click="reload">刷新</in-button>
    </div>
    <el-text v-if="!rows.length">暂无未完成的上传</el-text>
    <div v-for="row in rows" :key="row.uploadId" class="border rounded p-2 flex flex-col gap-2">
      <span class="break-all"
        >{{ row.filename }} · {{ bytes(row.receivedBytes) }} / {{ bytes(row.size) }}</span
      >
      <el-text>截止 {{ new Date(row.expiresAt).toLocaleString() }} · {{ row.policyId }}</el-text>
      <div class="flex gap-3">
        <in-button
          v-if="row.state === 'CREATED'"
          :disabled="busy || !!pending"
          link
          @click="select(row)"
          >选择原文件续传</in-button
        >
        <in-button v-else link :disabled="busy || !!pending" @click="status(row)"
          >核对校验结果</in-button
        >
        <in-button
          v-if="row.state === 'CREATED'"
          :disabled="busy || !!pending"
          link
          @click="cancel(row)"
          >取消原单</in-button
        >
      </div>
    </div>
    <el-pagination
      v-if="total > 10"
      :current-page="page"
      :page-size="10"
      :total="total"
      layout="prev, pager, next"
      :disabled="busy"
      @current-change="emit('page', $event)"
    />
    <el-alert v-if="chosen" type="info" :closable="false" :title="'续传 · ' + chosen.filename" />
    <el-form label-position="top" :disabled="busy || !!pending" @submit.prevent>
      <el-form-item v-if="!chosen" label="新建分片上传">
        <in-select v-model="policy" :options="choices" placeholder="默认业务附件" />
      </el-form-item>
      <input
        :key="key"
        type="file"
        :disabled="busy || !!pending"
        accept=".pdf,.xlsx"
        aria-label="选择分片文档"
        @change="pick"
      />
    </el-form>
    <el-progress v-if="busy || progress" :percentage="progress" />
    <el-alert v-if="note" type="warning" :closable="false" :title="note" />
    <el-alert v-if="pending" type="warning" :closable="false" :title="'待核对操作号 ' + pending" />
    <div class="flex flex-wrap justify-end gap-2">
      <in-button v-if="busy" :disabled="cancelling" @click="pause">暂停</in-button>
      <in-button v-if="chosen" :disabled="busy || !!pending" @click="select()">返回新建</in-button>
      <in-button v-if="pending" :loading="busy" @click="lookup">核对原单</in-button>
      <in-button v-else type="primary" :loading="busy" :disabled="!file" @click="run">{{
        chosen ? "继续上传" : "开始上传"
      }}</in-button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { onScopeDispose, ref, shallowRef } from "vue";
import {
  MultipartStatusAPI,
  MultipartUpload,
  type PendingUpload,
  isApiError,
  Message,
} from "@ingot/admin-core";
import { bytes } from "../table";
defineProps<{
  rows: PendingUpload[];
  choices: { label: string; value: string }[];
  total: number;
  page: number;
}>();
const emit = defineEmits<{ page: [page: number]; reload: []; done: []; busy: [busy: boolean] }>();
const chosen = shallowRef<PendingUpload>(),
  file = shallowRef<File>();
const key = ref(0),
  policy = ref(""),
  progress = ref(0),
  busy = ref(false),
  cancelling = ref(false),
  note = ref(""),
  pending = ref("");
let task: MultipartUpload | undefined,
  active = true,
  paused = false;
const controller = new AbortController();
onScopeDispose(() => {
  controller.abort();
  active = false;
  task?.pause();
});
function reload() {
  emit("reload");
}
function select(row?: PendingUpload) {
  chosen.value = row;
  file.value = undefined;
  progress.value = 0;
  key.value++;
  note.value = "";
}
function pick(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0];
  note.value = "";
}
function pause() {
  paused = true;
  task?.pause();
}
async function execute(
  perform: (op: MultipartUpload) => Promise<void>,
  op = new MultipartUpload(),
) {
  if (busy.value) return;
  task = op;
  busy.value = true;
  emit("busy", true);
  paused = false;
  note.value = "";
  try {
    await perform(op);
  } catch (e) {
    if (!active) return;
    if (!cancelling.value) select(chosen.value);
    const status = isApiError(e) ? e.status : undefined;
    const headers = isApiError(e) ? e.response?.headers : undefined;
    const retry = Number(headers?.["retry-after"] ?? headers?.["Retry-After"]);
    note.value = paused
      ? "已暂停。刷新后按原会话继续。"
      : status === 429
        ? "请求过于频繁，请在 " +
          (Number.isSafeInteger(retry) && retry > 0 ? retry : 3) +
          " 秒后核对原单。"
        : status === 410
          ? "会话已过期，请重新创建。"
          : status === 413
            ? "容量或策略上限不足，请调整后重试。"
            : status === 409
              ? "会话状态冲突，请刷新核对。"
              : isApiError(e)
                ? "请求中断或权限变化，请核对原单。"
                : e instanceof Error
                  ? e.message
                  : "操作未完成，请核对原单。";
  } finally {
    if (active) {
      pending.value = op.requestId;
      busy.value = false;
      cancelling.value = false;
      emit("busy", false);
      reload();
    }
  }
}
async function run() {
  const selected = file.value;
  if (!selected || pending.value) return;
  await execute(async (op) => {
    await op.start(
      selected,
      chosen.value?.policyId || policy.value || "BUSINESS_ATTACHMENT",
      (n) => (progress.value = Math.floor((n / selected.size) * 100)),
      chosen.value,
    );
    if (active) {
      Message.success("文件已上传");
      emit("done");
    }
  });
}
async function status(row: PendingUpload) {
  await execute(async () => {
    const result = (await MultipartStatusAPI(row.uploadId, controller.signal)).data;
    if (!active || row.uploadId !== result.uploadId) return;
    if (result.state === "BOUND") emit("done");
    else note.value = "正在核验原单，请稍后再查";
  });
}
async function cancel(row: PendingUpload) {
  if (pending.value || busy.value) return;
  cancelling.value = true;
  await execute(async (op) => {
    await op.cancel(row.uploadId);
    if (active) {
      select();
      Message.success("已取消上传");
    }
  });
}
async function lookup() {
  if (!task) return;
  await execute(async (op) => {
    const result = await op.reconcile();
    if (active) {
      select();
      if (result.state === "BOUND") emit("done");
      else Message.success("原操作已提交，请核对会话");
    }
  }, task);
}
</script>
