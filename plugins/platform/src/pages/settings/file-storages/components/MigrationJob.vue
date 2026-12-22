<template>
  <section class="migration-job">
    <div class="lookup">
      <el-input v-model="input" clearable maxlength="36" placeholder="输入迁移任务号" />
      <in-button :disabled="!valid" :loading="busy" @click="lookup">查询迁移进度</in-button>
    </div>
    <QueryError :message="query ? error : ''" @retry="retry" />
    <el-alert
      v-if="data"
      :type="data.state === 'SUCCEEDED' ? 'success' : data.state === 'FAILED' ? 'warning' : 'info'"
      :closable="false"
      :title="label"
    >
      <p>已切换 {{ data.processed }} / {{ data.total }} 个文件</p>
      <el-progress
        v-if="data.total"
        :percentage="Math.floor((data.processed * 100) / data.total)"
      />
    </el-alert>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { MigrationJobAPI } from "@/api/settings/files";
import { useFileQuery } from "../../files/useOps";
import QueryError from "../../files/components/QueryError.vue";
const props = defineProps<{ job: string }>();
const input = ref(""),
  query = ref("");
const valid = computed(() => /^[a-zA-Z0-9_-]{1,36}$/.test(input.value));
const { data, error, busy, retry } = useFileQuery(
  "migration",
  () => ({ job: query.value }),
  () => !!query.value,
  (q, signal) => MigrationJobAPI(String(q.job), signal),
);
function lookup() {
  if (valid.value) {
    if (query.value === input.value) void retry();
    else query.value = input.value;
  }
}
watch(
  () => props.job,
  (id) => {
    input.value = id;
    lookup();
  },
  { immediate: true },
);
watch(input, () => {
  if (input.value !== query.value) query.value = "";
});
watch(
  [data, error, busy],
  ([job, err, loading], _, cleanup) => {
    if (
      loading ||
      !job ||
      err ||
      job.state === "SUCCEEDED" ||
      (job.state === "FAILED" && !job.retryAt)
    )
      return;
    const timer = setTimeout(
      () => void retry(),
      job.retryAt ? Math.max(3000, Date.parse(job.retryAt) - Date.now()) : 3000,
    );
    cleanup(() => clearTimeout(timer));
  },
  { immediate: true },
);
const label = computed(() => {
  const j = data.value;
  if (!j) return "";
  if (j.state === "QUEUED") return "已排队，等待复制";
  if (j.state === "RUNNING") return "正在复制和核验";
  if (j.state === "SUCCEEDED") return "迁移已完成";
  if (j.retryAt) return "存储暂不可用，将自动重试";
  return j.errorCode === "RevisionConflict"
    ? "文件版本发生变化，冲突文件保留在原空间"
    : "迁移失败，请核查任务和源空间";
});
</script>

<style scoped>
.migration-job {
  display: flex;
  flex-direction: column;
  gap: var(--in-space-2);
  width: min(400px, 100%);
}
.migration-job :deep(.el-alert) {
  background-color: var(--in-bg-color-muted);
}
.migration-job :deep(.el-alert__content) {
  width: 100%;
}
.migration-job p {
  margin-block: var(--in-space-2);
  color: var(--in-text-color-secondary);
}
.lookup {
  display: flex;
  align-items: center;
  gap: var(--in-space-3);
}
.lookup .el-input {
  min-width: 0;
  flex: 1;
}
</style>
