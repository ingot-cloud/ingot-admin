<template>
  <section class="file-list-body" :class="{ 'is-dev': dev }">
    <slot />
  </section>
</template>

<script setup lang="ts">
const dev = import.meta.env.DEV;
</script>

<style scoped>
/* 页面框架只分配一次剩余高度，统计和提示按内容占高。 */
.file-list-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  gap: var(--in-space-5);
  padding: var(--in-space-5);
}
.file-list-body > :deep(.in-table) {
  flex: 1;
  padding: 0;
}
.file-list-body :deep(.in-table__tools),
.file-list-body :deep(.in-table__tools-start),
.file-list-body :deep(.in-table__tools-end) {
  flex-wrap: wrap;
  max-width: 100%;
}
.file-list-body :deep(.in-table__tools),
.file-list-body :deep(.in-table__tools-end) {
  align-items: flex-start;
}
.file-list-body :deep(.in-table__tools-end) {
  flex: 1 0 auto;
}
.file-list-body :deep(.in-table__tools-end:empty) {
  display: none;
}
.file-list-body :deep(td.el-table-fixed-column--right) {
  background-color: var(--in-bg-color-surface);
}
/* 开发工具浮钮位于右下角和底部中央，窄屏分页整体上移避让。 */
.file-list-body.is-dev :deep(.in-table__pagination) {
  padding-inline-end: calc(2 * var(--in-space-5));
}
@media (max-width: 760px) {
  .file-list-body :deep(.in-table__pagination) {
    overflow-x: auto;
    justify-content: safe center;
  }
  .file-list-body.is-dev :deep(.in-table__pagination) {
    padding-inline-end: 0;
    padding-bottom: calc(2 * var(--in-space-5));
  }
  .file-list-body :deep(.el-pagination) {
    --el-pagination-button-width: 26px;
  }
}
</style>
