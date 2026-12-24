<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header>
      <in-page-header
        :title="auditTitle(domain)"
        :description="
          domain === AuthorizationDomain.PLATFORM
            ? '查询平台治理和文件中心的操作记录，核对操作者与变更内容。'
            : '查询当前组织的成员、角色与应用等操作记录。'
        "
      >
        <template #action><BizHelpLink :view-path="HELP_VIEWS[domain]" /></template>
      </in-page-header>
    </template>
    <BizAuditGate
      :domain="domain"
      source="IAM"
      :read-action="readAction"
      :file-read-action="fileReadAction"
      v-slot="{ capabilities }"
    >
      <in-split-layout>
        <in-biz-tabs
          v-if="
            $slots.files &&
            capabilities.sources.includes('IAM') &&
            capabilities.sources.includes('FILE')
          "
          v-model="source"
        >
          <in-biz-tab-panel
            v-if="
              capabilities.mode === 'CENTRAL' &&
              capabilities.supportsAllSources &&
              $slots.overview &&
              !lockedTarget
            "
            name="overview"
            title="全部"
            fill
          >
            <slot v-if="source === 'overview'" name="overview" />
          </in-biz-tab-panel>
          <in-biz-tab-panel
            name="governance"
            :title="domain === AuthorizationDomain.PLATFORM ? '平台治理' : '组织治理'"
            fill
          >
            <AuditRecords
              v-if="source === 'governance'"
              v-bind="props"
              @clear-target="emit('clear-target')"
            />
          </in-biz-tab-panel>
          <in-biz-tab-panel name="files" title="文件中心" fill>
            <slot v-if="source === 'files'" name="files" />
          </in-biz-tab-panel>
        </in-biz-tabs>
        <slot v-else-if="capabilities.sources.includes('FILE')" name="files" />
        <AuditRecords v-else v-bind="props" @clear-target="emit('clear-target')" />
      </in-split-layout>
    </BizAuditGate>
  </in-page-frame>
</template>
<script setup lang="ts">
import { ref, watch } from "vue";
import { useCapabilities } from "@ingot/admin-core";
import { AuthorizationDomain } from "../../models/iam/constants";
import BizHelpLink from "../../help/BizHelpLink.vue";
import BizAuditGate from "./BizAuditGate.vue";
import AuditRecords from "./AuditRecords.vue";
import { auditTitle, type AuditOptions } from "./useOps";

const { fileReadAction, ...props } = defineProps<AuditOptions & { fileReadAction?: string }>();
const emit = defineEmits<{ "clear-target": [] }>();
const source = ref("governance");
const { contextEpoch, version, unavailable } = useCapabilities();
watch(
  [contextEpoch, version, unavailable, () => props.lockedTarget],
  () => {
    source.value = "governance";
  },
  { flush: "sync" },
);
const HELP_VIEWS = {
  TENANT: "org.iam.authorization.audit",
  PLATFORM: "platform.iam.authorization.audit",
} as const;
</script>
