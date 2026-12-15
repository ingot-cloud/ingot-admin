<template>
  <in-dialog
    :model-value="true"
    :title="title"
    :tone="revoke ? 'danger' : 'default'"
    width="min(510px, 94vw)"
    :show-close="!saving"
    :close-on-press-escape="!saving"
    @update:model-value="privateClose"
  >
    <el-alert :title="impact" :type="revoke ? 'error' : 'info'" :closable="false" show-icon />
    <div class="my-4 flex flex-col gap-1">
      <span>目标密钥 ID</span>
      <KeyIdentifier :value="intent.key.kid" label="目标密钥 ID" />
    </div>
    <el-form label-position="top" @submit.prevent>
      <el-form-item
        :label="direct ? '操作原因' : '申请原因'"
        required
        :error="reason && !validReason(reason) ? '请填写 1 至 200 个字符，不含换行或控制字符' : ''"
      >
        <el-input
          v-model="reason"
          :disabled="saving"
          :maxlength="200"
          show-word-limit
          placeholder="请简述原因，勿填密钥或其他秘密"
        />
      </el-form-item>
      <el-form-item v-if="required" :label="`请输入“${required}”`" required>
        <el-input v-model="confirmation" :disabled="saving" autocomplete="off" />
      </el-form-item>
    </el-form>
    <template #footer>
      <in-button :disabled="saving" @click="privateClose">取消</in-button>
      <in-button
        :loading="saving"
        :disabled="!ready"
        :type="revoke ? 'danger' : 'primary'"
        @click="privateSubmit"
        >{{ submitLabel }}</in-button
      >
    </template>
  </in-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { JwtKeyMode, JwtKeyStatus, type JwtKeyIntent } from "@/models/jwtKey";
import { requiredConfirmation, validReason } from "../useOps";
import KeyIdentifier from "./KeyIdentifier.vue";

const props = defineProps<{ intent: JwtKeyIntent; saving: boolean; disabled: boolean }>();
const emit = defineEmits<{
  cancel: [];
  submit: [reason: string, confirmation: string];
}>();
const reason = ref("");
const confirmation = ref("");
const revoke = computed(() => props.intent.action === "revoke");
const direct = computed(() => props.intent.mode === JwtKeyMode.Direct);
const required = computed(() => requiredConfirmation(props.intent));
const submitLabel = computed(() => {
  if (direct.value) return revoke.value ? "立即吊销" : "立即轮换";
  return revoke.value ? "提交吊销申请" : "提交轮换申请";
});
const current = computed(() => props.intent.key.status === JwtKeyStatus.Signing);
const title = computed(() =>
  !revoke.value ? "主动轮换签名密钥" : current.value ? "紧急吊销并更换密钥" : "吊销历史验签密钥",
);
const impact = computed(() => {
  const when = direct.value ? "确认后立即执行。" : "签发端核准后执行。";
  if (!revoke.value) return when + "新令牌改用新密钥。已签发的令牌仍可验签至到期。";
  const scope = current.value
    ? "当前密钥及其备用将被废弃，系统会生成全新密钥。"
    : "仅吊销该历史版本，当前签名密钥不变。";
  return `${when}${scope}该版本签发的令牌将无法通过验签，相关用户可能需要重新登录。吊销不可撤销。`;
});
const ready = computed(
  () =>
    !props.saving &&
    !props.disabled &&
    validReason(reason.value) &&
    (!required.value || confirmation.value === required.value),
);

function privateClose() {
  if (!props.saving) emit("cancel");
}

function privateSubmit() {
  if (ready.value) emit("submit", reason.value, confirmation.value);
}
</script>
