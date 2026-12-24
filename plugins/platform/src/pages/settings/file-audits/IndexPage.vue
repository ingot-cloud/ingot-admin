<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header>
      <in-page-header description="按操作号核对授权和文件变更。授权通过仅表示允许取件。"
        ><template #action><BizHelpLink view-path="platform.settings.file.audits" /></template
      ></in-page-header>
    </template>
    <BizAuditGate
      :domain="AuthorizationDomain.PLATFORM"
      source="FILE"
      :read-action="permission('read', 'audit')"
      ><AuditList
    /></BizAuditGate>
  </in-page-frame>
</template>
<script setup lang="ts">
import { permission } from "../files/useOps";
import { AuthorizationDomain, BizAuditGate, BizHelpLink } from "@ingot/admin-common";
import AuditList from "./AuditList.vue";
</script>
