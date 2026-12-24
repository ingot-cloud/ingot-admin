<template>
  <div v-if="failure" class="audit-feedback" :aria-busy="retrying">
    <div class="audit-feedback__content">
      <el-icon class="audit-feedback__icon" :size="28" aria-hidden="true">
        <WarningFilled />
      </el-icon>
      <div role="status">
        <h3>{{ failure.title }}</h3>
        <p>{{ failure.description }}</p>
      </div>
      <in-button type="primary" :icon="Refresh" :loading="retrying" @click="privateRetry">
        重试
      </in-button>
    </div>
  </div>
  <el-empty v-else-if="!allowed || forbidden" :description="denied" />
  <el-skeleton v-else-if="!data" animated :rows="4" />
  <el-empty v-else-if="!data.enabled" description="当前系统未启用操作审计" />
  <el-empty v-else-if="!sources.length" :description="denied" />
  <slot v-else :capabilities="{ ...data, sources }" />
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { Refresh, WarningFilled } from "@element-plus/icons-vue";
import { useQuery } from "@tanstack/vue-query";
import { isApiError, refreshSessionPermissions, useCapabilities } from "@ingot/admin-core";
import { AuditCapabilitiesAPI } from "../../api/audit";
import { auditTitle } from "./useOps";
import type { AuthorizationDomain } from "../../models/iam/constants";

const props = defineProps<{
  domain: AuthorizationDomain;
  source: "IAM" | "FILE";
  readAction: string;
  fileReadAction?: string;
}>();
const { contextEpoch, version, unavailable, hasAction } = useCapabilities();
const denied = computed(() =>
  props.source === "IAM"
    ? `没有查看${auditTitle(props.domain)}的权限`
    : "没有查看文件操作日志的权限",
);
const canRead = (source: "IAM" | "FILE") =>
  (source === props.source && hasAction(props.readAction)) ||
  (source === "FILE" && !!props.fileReadAction && hasAction(props.fileReadAction));
const allowed = computed(() => !unavailable.value && (canRead(props.source) || canRead("FILE")));
const { data, error, refetch } = useQuery({
  queryKey: computed(() => ["audit-capabilities", props.domain, contextEpoch.value, version.value]),
  enabled: allowed,
  queryFn: ({ signal }) => AuditCapabilitiesAPI(props.domain, signal).then((r) => r.data),
  meta: { skipGlobalError: true },
  retry: false,
  gcTime: 0,
});
const sources = computed(() => data.value?.sources.filter(canRead) ?? []);
const apiError = computed(() => (isApiError(error.value) ? error.value : undefined));
const forbidden = computed(
  () => apiError.value?.status === 403 || apiError.value?.code === "ActionDenied",
);
const retrying = ref(false);
const failure = computed<{ title: string; description: string } | undefined>((previous) => {
  // 重新请求会先清空查询错误。保留提示和按钮，避免短暂切回骨架屏。
  if (retrying.value) return previous;
  if (unavailable.value)
    return { title: "暂时无法确认查看权限", description: "请稍后重试，重新获取当前账号的权限。" };
  if (!allowed.value || forbidden.value || !error.value) return;
  const issue = apiError.value;
  if (issue?.code === "temporarily_unavailable" || issue?.code === "BFF_IDENTITY_UNAVAILABLE")
    return {
      title: "暂时无法验证登录状态",
      description: "请稍后重试。如果仍无法查看，请联系管理员检查登录服务。",
    };
  if (issue?.code === "AuditUnavailable")
    return { title: "审计服务暂时不可用", description: "请稍后重试，重新加载操作记录。" };
  if (issue?.kind === "network" || issue?.kind === "timeout")
    return { title: "暂时无法连接服务器", description: "请检查网络连接后重试。" };
  return { title: "无法加载操作记录", description: "请稍后重试。如问题持续，请联系管理员。" };
});

async function privateRetry() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    if (unavailable.value) await refreshSessionPermissions().catch(() => undefined);
    else if (allowed.value) await refetch();
  } finally {
    retrying.value = false;
  }
}
</script>

<style scoped>
.audit-feedback {
  display: flex;
  min-width: 0;
  min-height: 0;
  padding: var(--in-page-gutter);
  overflow: auto;
  box-sizing: border-box;
}
.audit-feedback__content {
  margin: auto;
  max-width: 360px;
  text-align: center;
}
.audit-feedback__icon {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--in-color-warning) 12%, transparent);
  color: var(--in-color-warning);
}
h3 {
  margin: 16px 0 6px;
  color: var(--in-text-color);
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
}
p {
  margin: 0 0 20px;
  color: var(--in-text-color-secondary);
  font-size: 14px;
  line-height: 22px;
}
</style>
