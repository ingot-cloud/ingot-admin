<template>
  <in-dialog
    :model-value="true"
    title="密钥变更工单"
    width="min(540px, 94vw)"
    :show-close="!checking"
    :close-on-press-escape="!checking"
    @update:model-value="privateClose"
  >
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <strong>{{ operation.action === "rotate" ? "主动轮换" : "吊销密钥" }}</strong>
      <in-tag-enum :value="operation.status" :enum-obj="operationStatus" />
    </div>
    <el-alert :title="guidance" :type="tone" :closable="false" show-icon />
    <dl class="operation-fields">
      <dt>执行方式</dt>
      <dd>{{ direct ? "直接执行" : "独立签批" }}</dd>
      <dt>工单号</dt>
      <dd><KeyIdentifier :value="operation.requestId" label="工单号" /></dd>
      <dt>原密钥 ID</dt>
      <dd><KeyIdentifier :value="operation.kid" label="原密钥 ID" /></dd>
      <template v-if="operation.targetKid">
        <dt>新密钥 ID</dt>
        <dd><KeyIdentifier :value="operation.targetKid" label="新密钥 ID" /></dd>
      </template>
      <dt>申请时间</dt>
      <dd>{{ displayTime(operation.requestedAt) }}</dd>
      <template v-if="!direct">
        <dt>申请截止</dt>
        <dd>{{ displayTime(operation.expiresAt) }}</dd>
      </template>
    </dl>
    <el-alert v-if="error" type="warning" :title="error" :closable="false" show-icon />
    <template #footer>
      <in-button :disabled="checking" @click="privateClose">关闭</in-button>
      <in-button type="primary" :loading="checking" @click="emit('refresh')">查询进度</in-button>
    </template>
  </in-dialog>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { JwtKeyMode, JwtOperationStatus, type JwtKeyOperation } from "@/models/jwtKey";
import { displayTime, operationStatus } from "../table";
import KeyIdentifier from "./KeyIdentifier.vue";

const props = defineProps<{ operation: JwtKeyOperation; checking: boolean; error: string }>();
const emit = defineEmits<{ close: []; refresh: [] }>();
const direct = computed(() => props.operation.mode === JwtKeyMode.Direct);
const guidance = computed(() => {
  switch (props.operation.status) {
    case JwtOperationStatus.Pending:
      return props.operation.action === "rotate"
        ? "申请已登记。请由独立签发人核对本站点，选择 JWT 轮换，填写下方工单号及原、新密钥 ID。签批后请查询进度。"
        : "申请已登记。请由独立签发人核对本站点，选择 JWT 吊销，填写下方工单号和原密钥 ID。签批后请查询进度。";
    case JwtOperationStatus.Replacing:
      return "原密钥已吊销，新密钥尚未确认启用。请查询进度，无需重复吊销。";
    case JwtOperationStatus.Applied:
      if (direct.value) {
        if (props.operation.action === "rotate")
          return "轮换已完成。新令牌使用新密钥，旧令牌仍可验签至到期。";
        return props.operation.targetKid
          ? "原密钥已吊销，全新签名密钥已启用。相关用户可能需要重新登录。"
          : "历史密钥已吊销，当前签名密钥不变。";
      }
      return "本站点已执行。请核对签发端回执，确认所有节点均已生效。";
    case JwtOperationStatus.Expired:
      return "申请已过期。请核对已发布的签名策略和当前密钥后再决定是否重新申请。";
    case JwtOperationStatus.Conflict:
      return "当前签名版本已变化，请刷新清单并核对实际密钥。";
    default:
      return "无法识别当前进度，请联系站点运维核实。";
  }
});
const tone = computed(() =>
  props.operation.status === JwtOperationStatus.Applied
    ? "success"
    : props.operation.status === JwtOperationStatus.Pending
      ? "info"
      : "warning",
);

function privateClose() {
  if (!props.checking) emit("close");
}
</script>

<style lang="postcss" scoped>
.operation-fields {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--in-space-3);
  & dt {
    color: var(--in-text-color-secondary);
  }
  & dd {
    margin: 0;
  }
}
</style>
