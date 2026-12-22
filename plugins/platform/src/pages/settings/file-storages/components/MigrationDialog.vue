<template>
  <el-dialog
    title="迁移受管空间"
    :model-value="true"
    width="min(480px,94vw)"
    :close-on-click-modal="false"
    :show-close="!busy"
    :close-on-press-escape="!busy"
    @close="emit('close')"
  >
    <el-alert
      type="info"
      :closable="false"
      title="逐个核对原件和派生文件。源副本在切换后保留 24 小时，仍占用源空间容量。"
    />
    <el-form label-position="top" :disabled="busy || !!pending" @submit.prevent>
      <el-form-item label="源空间"
        >{{ row.name }} · {{ bytes(row.usedBytes) }} 可见占用</el-form-item
      >
      <el-form-item label="目标空间" required>
        <in-page-select
          v-model="target"
          :load-data="targets"
          value-field="id"
          label-field="name"
          placeholder="选择同一受管端点的可写空间"
          :filterable="false"
        />
      </el-form-item>
      <el-form-item label="操作原因" required
        ><el-input v-model="reason" maxlength="200" placeholder="说明迁移原因"
      /></el-form-item>
    </el-form>
    <el-alert v-if="pending" :title="'待核对操作号 ' + pending" type="warning" :closable="false" />
    <el-alert v-else-if="stale" title="空间已变更，请重新选择。" type="warning" :closable="false" />
    <template #footer>
      <in-button :disabled="busy" @click="emit('close')">关闭</in-button>
      <in-button v-if="pending" :loading="busy" @click="check">核对结果</in-button>
      <in-button
        v-else
        :loading="busy"
        type="primary"
        :disabled="stale || !target || !reason.trim()"
        @click="submit"
        >提交迁移</in-button
      >
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { MigrateStorageAPI, StoragesAPI } from "@/api/settings/files";
import type { Storage } from "@/models/files";
import { useFileMutation } from "../../files/useOps";
import { bytes } from "../../files/table";
const props = defineProps<{ row: Storage }>();
const emit = defineEmits<{ close: []; submitted: [id: string] }>();
const target = ref(""),
  reason = ref("");
const { version, id } = props.row;
const stale = computed(() => props.row.version !== version || props.row.status !== "DRAINING");
const { busy, pending, reconcile, run } = useFileMutation(undefined, "storage");
async function targets({ current: page, size: pageSize }: { current: number; size: number }) {
  const { data } = await StoragesAPI({ status: "ACTIVE", page, pageSize });
  return {
    current: page,
    size: pageSize,
    total: Number(data.total),
    records: data.items.map((r) => ({
      ...r,
      disabled: r.driver !== props.row.driver || r.id === id,
    })),
  };
}
async function submit() {
  if (stale.value || !target.value || !reason.value.trim()) return;
  const body = {
    expectedVersion: version,
    targetStorageId: target.value,
    reason: reason.value.trim(),
  };
  const response = await run((key) => MigrateStorageAPI(id, body, key));
  if (response?.jobId) emit("submitted", response.jobId);
}
async function check() {
  const response = await reconcile();
  if (response?.jobId) emit("submitted", response.jobId);
}
</script>
