<template>
  <el-dialog
    :title="refId ? '创建分享' : '撤销分享'"
    :model-value="true"
    append-to-body
    width="min(480px,94vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!busy"
    :show-close="!busy"
    @close="close"
  >
    <template v-if="!shareId && !row && !created && !pending">
      <el-alert
        type="info"
        :closable="false"
        title="任何持有链接的人均可下载。到期时间不得超过文件截止时间和策略允许的时长。"
      />
      <p v-if="maxSeconds">策略允许最长 {{ maxSeconds }} 秒</p>
      <p v-if="until">文件截止时间 {{ time(until) }}</p>
      <el-text v-if="expires && !withinLimit" type="warning"
        >请选择将来且未超过上限的时间。</el-text
      >
      <el-form label-position="top" @submit.prevent :disabled="busy">
        <el-form-item label="到期时间" required
          ><el-date-picker v-model="expires" type="datetime" placeholder="选择到期时间"
        /></el-form-item>
        <el-form-item label="分享原因" required
          ><el-input v-model="reason" maxlength="200" placeholder="填写分享原因"
        /></el-form-item>
      </el-form>
    </template>
    <el-alert v-if="pending" :title="'待核对操作号 ' + pending" type="warning" :closable="false" />
    <template v-if="shareId">
      <el-alert
        type="warning"
        :closable="false"
        title="原链接无法再次显示。请先撤销原分享，再按需创建。"
      />
      <QueryError :message="error" @retry="retry" />
      <p class="break-all">分享编号 {{ shareId }}</p>
    </template>
    <template v-if="share">
      <p class="break-all">文件 {{ share.fileId }} · {{ states[share.state] }}</p>
      <p>到期时间 {{ time(share.expiresAt) }}</p>
      <template v-if="address">
        <el-alert title="链接仅显示一次。关闭窗口或切换标签页后将清除。" :closable="false" />
        <p class="break-all select-all">{{ address }}</p>
        <in-button type="primary" @click="copy">复制链接</in-button>
      </template>
      <p v-else-if="share.state === 'ACTIVE'">确认撤销后，原链接将立即失效。</p>
    </template>
    <template #footer>
      <in-button :disabled="busy" @click="close">关闭</in-button>
      <in-button v-if="pending" :loading="busy" @click="check">核对结果</in-button>
      <in-button
        v-else-if="share && share.state === 'ACTIVE' && allows(share, 'revoke', 'share')"
        type="danger"
        :loading="busy"
        @click="revoke"
        >撤销分享</in-button
      >
      <in-button
        v-else-if="refId && !created && !shareId"
        :disabled="!valid"
        :loading="busy"
        type="primary"
        @click="create"
        >生成链接</in-button
      >
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, ref, watch, onDeactivated, onScopeDispose } from "vue";
import { toApiInstant } from "@ingot/shared";
import {
  CreateFileShareAPI,
  OwnFileShareAPI,
  RevokeFileShareAPI,
  useCapabilities,
  Message,
  type FileShare,
} from "@ingot/admin-core";
import { PolicyAPI } from "@/api/settings/files";
import QueryError from "../../files/components/QueryError.vue";
import { time } from "../../files/table";
import { allows, permission, useFileMutation, useFileQuery } from "../../files/useOps";
import { states } from "../table";
const props = defineProps<{
  id?: string;
  refId?: string;
  row?: FileShare;
  policyId?: string;
  until?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const { hasAction, contextEpoch, version, unavailable } = useCapabilities();
const { busy, pending, run, reconcile, recoveredShare } = useFileMutation(undefined, "share");
const shareId = computed(() => props.id || recoveredShare.value);
const {
  data: own,
  error,
  retry,
} = useFileQuery(
  "own-share",
  () => ({ id: shareId.value }),
  () => !!shareId.value && hasAction(permission("read", "share")),
  (q, s) => OwnFileShareAPI(String(q.id), s),
);
const address = ref(""),
  reason = ref(""),
  expires = ref<Date>(),
  created = ref<FileShare>();
const share = computed(() => props.row ?? created.value ?? own.value);
const { data: policy } = useFileQuery(
  "share-limit",
  () => ({ id: props.policyId }),
  () =>
    !!props.refId && !!props.policyId && !created.value && hasAction(permission("read", "policy")),
  (q, s) => PolicyAPI(String(q.id), s),
);
const maxSeconds = computed(() => policy.value?.shareMaxSeconds);
const withinLimit = computed(
  () =>
    !!expires.value &&
    expires.value.getTime() > Date.now() &&
    (!props.until || expires.value.getTime() <= Date.parse(props.until)) &&
    (maxSeconds.value === undefined ||
      expires.value.getTime() <= Date.now() + maxSeconds.value * 1000),
);
const valid = computed(() => !!reason.value.trim() && withinLimit.value);
let closed = false;
function clear() {
  closed = true;
  address.value = "";
}
function close() {
  clear();
  emit("close");
}
function hide() {
  if (document.hidden && props.refId) close();
}
document.addEventListener("visibilitychange", hide);
window.addEventListener("pagehide", close);
onDeactivated(close);
onScopeDispose(() => {
  clear();
  document.removeEventListener("visibilitychange", hide);
  window.removeEventListener("pagehide", close);
});
watch([contextEpoch, version, unavailable], close, { flush: "sync" });
async function create() {
  const refId = props.refId;
  if (
    !valid.value ||
    !expires.value ||
    !refId ||
    expires.value.getTime() <= Date.now() ||
    !hasAction(permission("create", "share"))
  )
    return;
  const expiresAt = toApiInstant(expires.value);
  if (!expiresAt) return;
  const body = { expiresAt, reason: reason.value.trim() };
  const result = await run((key) => CreateFileShareAPI(refId, body, key));
  if (closed || !result) return;
  created.value = result.share;
  if (
    result.share.refId === refId &&
    result.share.state === "ACTIVE" &&
    /^\/files\/v1\/shared\/[A-Za-z0-9_-]{43}$/.test(result.path)
  )
    address.value = location.origin + result.path;
  else Message.warning("无法确认链接，请撤销原分享");
}
async function copy() {
  if (!address.value || closed) return;
  try {
    await navigator.clipboard.writeText(address.value);
    Message.success("链接已复制");
  } catch {
    Message.warning("无法写入剪贴板，请手动复制");
  }
}
async function revoke() {
  const row = share.value;
  if (!row || !allows(row, "revoke", "share")) return;
  address.value = "";
  const result = await run((key) => RevokeFileShareAPI(row, key));
  if (result) {
    Message.success("分享已撤销");
    close();
  }
}
async function check() {
  const result = await reconcile();
  if (result && !result.shareId) close();
}
</script>
