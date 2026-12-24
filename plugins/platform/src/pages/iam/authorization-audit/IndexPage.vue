<template>
  <BizIamAuthorizationAudit
    :domain="AuthorizationDomain.PLATFORM"
    :read-action="IamAction.PLATFORM_AUDIT_READ"
    :query-options="AuthorizationAuditPageQueryOptions"
    :load-actor-members="loadPlatformMemberOptions"
    :locked-target="lockedTarget"
    @clear-target="privateClearTarget"
  >
    <template v-if="canReadFiles" #overview><AuditOverview /></template>
    <template v-if="canReadFiles" #files><AuditList /></template>
  </BizIamAuthorizationAudit>
</template>
<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useCapabilities } from "@ingot/admin-core";
import { BizIamAuthorizationAudit, AuthorizationDomain, IamAction } from "@ingot/admin-common";
import { AuthorizationAuditPageQueryOptions } from "@/api/iam/authorization-audit";
import { loadPlatformMemberOptions } from "../personnel/iamMemberOptions";
import AuditOverview from "../../settings/file-audits/AuditOverview.vue";
import AuditList from "../../settings/file-audits/AuditList.vue";
import { permission } from "../../settings/files/useOps";

const { hasAction, unavailable } = useCapabilities();
const canReadFiles = computed(
  () =>
    !unavailable.value &&
    hasAction(IamAction.PLATFORM_AUDIT_READ) &&
    hasAction(permission("read", "audit")),
);
const route = useRoute();
const router = useRouter();
const text = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : undefined;
const lockedTarget = computed(() => {
  const type = text(route.query.targetType);
  const id = text(route.query.targetId);
  return type && id ? { type, id } : undefined;
});
const privateClearTarget = (): void => {
  const query = { ...route.query };
  delete query.targetType;
  delete query.targetId;
  void router.replace({ query });
};
</script>
