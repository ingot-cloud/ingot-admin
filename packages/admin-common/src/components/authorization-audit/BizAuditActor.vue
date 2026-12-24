<template>
  <el-tooltip
    :content="memberId ? name + ' · ' + memberId : name"
    :show-after="350"
    placement="top"
  >
    <span class="block truncate">{{ name }}</span>
  </el-tooltip>
</template>
<script setup lang="ts">
defineProps<{ name: string; memberId?: string }>();
</script>
