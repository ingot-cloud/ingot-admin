<template>
  <el-drawer
    :model-value="true"
    :title="row.name + ' · 配额'"
    size="min(780px,100%)"
    :close-on-click-modal="false"
    @close="emit('close')"
  >
    <section class="flex flex-col h-full min-h-0 gap-3">
      <el-text class="self-start!"
        >已使用与预留仅统计可见文件。提交时将按实际占用和站点上限核对。</el-text
      >
      <QueryError :message="error" @retry="retry" />
      <in-table
        :data="data?.items ?? []"
        :headers="quotaHeaders"
        :loading="busy"
        table-id="platform-storage-quotas"
        row-key="id"
        :page="pager.info(data?.total)"
        page-layout="total, prev, pager, next"
        @handle-current-change="pager.current"
        @handle-size-change="pager.resize"
      >
        <template #tools-start>
          <in-page-select
            v-if="cross"
            v-model="tenant"
            :load-data="tenants"
            value-field="id"
            label-field="name"
            placeholder="筛选所属组织"
            clearable
          />
        </template>
        <template #tools-end>
          <in-button v-if="canAdd" type="primary" @click="open()">{{
            tenant ? "设置所选组织配额" : "设置平台配额"
          }}</in-button>
        </template>
        <template #actions="{ item }">
          <in-button v-if="writable && (!item.tenantId || cross)" link @click="open(item)"
            >调整</in-button
          >
        </template>
      </in-table>
    </section>
    <el-dialog
      v-if="draft"
      :model-value="true"
      append-to-body
      width="min(460px,94vw)"
      :title="draft.tenantId ? '组织配额 · ' + draft.tenantId : '平台自用配额'"
      :close-on-click-modal="false"
      :show-close="!saving"
      :close-on-press-escape="!saving"
      @close="dismiss"
    >
      <el-form label-position="top" :disabled="saving || !!pending" @submit.prevent>
        <el-form-item label="配额上限（字节）" required>
          <el-input-number
            v-model="limit"
            :min="0"
            :max="Number.MAX_SAFE_INTEGER"
            :precision="0"
            :controls="false"
            class="w-full!"
            placeholder="输入非负整数字节数"
          />
          <el-text v-if="tooSmall" type="warning">上限低于已用与预留之和</el-text>
          <el-text v-else-if="validBytes(limit)">{{ bytes(limit) }}</el-text>
        </el-form-item>
        <el-form-item label="操作原因" required
          ><el-input v-model="reason" maxlength="200" placeholder="说明原因，勿填写凭证或敏感信息"
        /></el-form-item>
      </el-form>
      <el-alert
        v-if="pending"
        type="warning"
        :closable="false"
        :title="'待核对操作号 ' + pending"
      />
      <el-alert
        v-else-if="stale"
        type="warning"
        :closable="false"
        title="配额已变化，请重新选择。"
      />
      <template #footer>
        <in-button :disabled="saving" @click="dismiss">{{ pending ? "关闭" : "取消" }}</in-button>
        <in-button v-if="pending" :loading="saving" @click="reconcile()">核对结果</in-button>
        <in-button v-else type="primary" :loading="saving" :disabled="!valid" @click="save"
          >保存</in-button
        >
      </template>
    </el-dialog>
  </el-drawer>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useCapabilities } from "@ingot/admin-core";
import { IamAction, usePlatformTenantOptions } from "@ingot/admin-common";
import { StorageQuotasAPI, SetStorageQuotaAPI } from "@/api/settings/files";
import type { Storage, StorageQuota } from "@/models/files";
import { useFileMutation, useFileQuery, permission } from "../../files/useOps";
import { bytes } from "../../files/table";
import QueryError from "../../files/components/QueryError.vue";
import { usePager, useStorageRights, quotaInput, validBytes } from "../useOps";
import { quotaHeaders } from "../table";
const props = defineProps<{ row: Storage }>();
const emit = defineEmits<{ close: [] }>();
const { hasAction } = useCapabilities();
const can = useStorageRights();
const writable = computed(() => can(props.row, "quota"));
const cross = computed(
  () => hasAction(permission("cross-tenant")) && hasAction(IamAction.PLATFORM_TENANT_READ),
);
const tenants = usePlatformTenantOptions();
const tenant = ref("");
const pager = usePager();
watch(tenant, pager.reset);
const { data, busy, error, retry } = useFileQuery(
  "storage-quotas",
  () => ({ ...pager.params.value, storageId: props.row.id, tenantId: tenant.value }),
  () => can(props.row, "read") && (!tenant.value || cross.value),
  StorageQuotasAPI,
);
pager.track(() => data.value?.total);
const canAdd = computed(
  () =>
    writable.value &&
    data.value &&
    !busy.value &&
    pager.params.value.page === 1 &&
    !data.value.items.some((item) => (item.tenantId ?? "") === (tenant.value || "")),
);
const draft = ref<Pick<StorageQuota, "tenantId" | "version" | "usedBytes" | "reservedBytes">>();
const limit = ref<number | null>(),
  reason = ref("");
const {
  run,
  busy: saving,
  pending,
  reconcile,
} = useFileMutation(() => {
  draft.value = undefined;
}, "storage");
function dismiss() {
  draft.value = undefined;
  if (pending.value) emit("close");
}
function open(row?: StorageQuota) {
  if (!writable.value || (!row && !canAdd.value)) return;
  draft.value = row ?? {
    tenantId: tenant.value || undefined,
    version: "0",
    usedBytes: 0,
    reservedBytes: 0,
  };
  limit.value = row?.limitBytes;
  reason.value = "";
}
const latest = computed(() =>
  data.value?.items.find((item) => item.tenantId === draft.value?.tenantId),
);
const stale = computed(
  () => !!draft.value && draft.value.version !== (latest.value?.version ?? "0"),
);
const tooSmall = computed(
  () =>
    !!latest.value &&
    validBytes(limit.value) &&
    limit.value < latest.value.usedBytes + latest.value.reservedBytes,
);
const valid = computed(
  () =>
    !stale.value &&
    !busy.value &&
    writable.value &&
    !!reason.value.trim() &&
    validBytes(limit.value) &&
    !tooSmall.value,
);
watch([error, writable, cross], () => {
  if (error.value || !writable.value || (draft.value?.tenantId && !cross.value)) dismiss();
});
async function save() {
  if (!valid.value || !draft.value || !validBytes(limit.value)) return;
  const body = quotaInput(draft.value, limit.value, reason.value);
  await run((key) => SetStorageQuotaAPI(props.row.id, body, key));
}
</script>
