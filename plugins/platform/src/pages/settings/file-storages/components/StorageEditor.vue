<template>
  <el-dialog
    :model-value="true"
    :title="original ? '编辑空间' : '新建空间'"
    width="min(480px,94vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!busy"
    :show-close="!busy"
    @close="emit('close')"
  >
    <el-form label-position="top" :disabled="busy || !!pending" @submit.prevent>
      <el-form-item label="空间名称" required
        ><el-input v-model="name" maxlength="200" placeholder="输入便于识别的名称"
      /></el-form-item>
      <template v-if="!original">
        <el-form-item label="存储驱动" required>
          <in-select
            v-model="driver"
            :options="options({ MINIO: 'MinIO', RUSTFS: 'RustFS' })"
            placeholder="选择已配置的驱动"
          />
        </el-form-item>
        <el-form-item
          label="配置别名"
          required
          :error="
            alias && !validAlias(alias)
              ? '请使用已登记的别名，以小写字母开头，只含小写字母、数字、下划线或短横线'
              : ''
          "
        >
          <el-input
            v-model="alias"
            maxlength="64"
            placeholder="填写部署别名，勿输入地址、桶名或密钥"
          />
        </el-form-item>
      </template>
      <template v-else>
        <el-form-item label="存储驱动与配置别名"
          >{{ original.driver }} · {{ original.configRef }}</el-form-item
        >
        <el-form-item label="状态" required>
          <in-select v-model="status" :options="options(states)" placeholder="选择空间状态" />
          <el-text v-if="status !== 'ACTIVE'" type="warning">{{
            status === "DRAINING"
              ? "停止接收新写入，保留已有文件读取。"
              : "仍有对象或未完成任务时无法停用。"
          }}</el-text>
        </el-form-item>
      </template>
      <el-form-item label="容量上限（字节）">
        <el-input-number
          v-model="limit"
          :min="0"
          :max="Number.MAX_SAFE_INTEGER"
          :precision="0"
          :controls="false"
          placeholder="留空跟随站点上限"
          class="w-full!"
        />
        <el-text v-if="validBytes(limit)">{{ bytes(limit) }}</el-text>
        <el-text v-else-if="original?.quotaBytes !== undefined">保存后恢复站点上限</el-text>
      </el-form-item>
      <el-form-item label="操作原因" required>
        <el-input v-model="reason" maxlength="200" placeholder="说明原因，勿填写凭证或敏感信息" />
      </el-form-item>
    </el-form>
    <el-alert v-if="pending" type="warning" :closable="false" :title="'待核对操作号 ' + pending" />
    <el-alert
      v-else-if="stale"
      type="warning"
      :closable="false"
      title="空间版本已变化，请关闭后重新打开。"
    />
    <template #footer>
      <in-button :disabled="busy" @click="emit('close')">{{ pending ? "关闭" : "取消" }}</in-button>
      <in-button v-if="pending" :loading="busy" @click="reconcile()">核对结果</in-button>
      <in-button v-else type="primary" :loading="busy" :disabled="!valid" @click="save"
        >保存</in-button
      >
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { CreateStorageAPI, UpdateStorageAPI } from "@/api/settings/files";
import type { Storage } from "@/models/files";
import { options, bytes } from "../../files/table";
import { useFileMutation } from "../../files/useOps";
import { storagePatch, validAlias, validBytes } from "../useOps";
import { states } from "../table";
const props = defineProps<{ row?: Storage }>();
const emit = defineEmits<{ close: [] }>();
// 编辑中的草稿只绑定打开时的版本，焦点刷新不能将草稿自动套用到新版本。
const original = props.row;
const stale = computed(() => original?.version !== props.row?.version);
const name = ref(original?.name ?? ""),
  alias = ref(""),
  driver = ref<Storage["driver"]>("MINIO");
const status = ref<Storage["status"]>(original?.status ?? "ACTIVE");
const limit = ref<number | null | undefined>(original?.quotaBytes),
  reason = ref("");
const { run, busy, pending, reconcile } = useFileMutation(() => emit("close"), "storage");
const changed = computed(
  () =>
    !original ||
    original.name !== name.value.trim() ||
    original.status !== status.value ||
    original.quotaBytes !== (limit.value ?? undefined),
);
const valid = computed(
  () =>
    !stale.value &&
    changed.value &&
    !!name.value.trim() &&
    !!reason.value.trim() &&
    (limit.value === null || limit.value === undefined || validBytes(limit.value)) &&
    (!!original || validAlias(alias.value)),
);
async function save() {
  if (!valid.value) return;
  const quota = limit.value ?? undefined;
  if (original) {
    const body = storagePatch(original, name.value, status.value, quota, reason.value);
    await run((key) => UpdateStorageAPI(original.id, body, key));
  } else {
    const body = {
      name: name.value.trim(),
      driver: driver.value,
      configRef: alias.value,
      reason: reason.value.trim(),
      ...(quota === undefined ? {} : { quotaBytes: quota }),
    };
    await run((key) => CreateStorageAPI(body, key));
  }
}
</script>
