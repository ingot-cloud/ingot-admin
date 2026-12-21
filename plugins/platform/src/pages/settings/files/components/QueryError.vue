<template>
  <el-alert v-if="message" :title="message" type="warning" :closable="false" show-icon
    ><in-button v-if="message.includes('暂时')" link @click="$emit('retry')"
      >重试</in-button
    ></el-alert
  >
</template>
<script setup lang="ts">
defineProps<{ message: string }>();
defineEmits<{ retry: [] }>();
</script>
