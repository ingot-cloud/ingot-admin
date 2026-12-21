<template>
  <in-page-frame mode="contained" surface="workspace">
    <template #header
      ><in-page-header description="按操作号核对授权和文件变更。授权通过仅表示允许取件。"
    /></template>
    <AuditList />
  </in-page-frame>
</template>
<script setup lang="ts">
import AuditList from "./AuditList.vue";
</script>
