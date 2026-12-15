<template>
  <in-page-frame mode="page" surface="workspace" class="security-settings">
    <DefineKeyActions v-slot="{ item }">
      <span class="inline-flex">
        <in-button
          v-if="showAction(item, 'rotate')"
          type="primary"
          link
          :disabled="actionsDisabled || pending(item, 'rotate')"
          @click="open(item, 'rotate')"
        >
          {{ pending(item, "rotate") ? "轮换待处理" : "主动轮换" }}
        </in-button>
        <in-button
          v-if="showAction(item, 'revoke')"
          type="danger"
          link
          :disabled="actionsDisabled || pending(item, 'revoke')"
          @click="open(item, 'revoke')"
        >
          {{
            pending(item, "revoke")
              ? "吊销待处理"
              : item.status === JwtKeyStatus.Signing
                ? "紧急吊销"
                : "吊销"
          }}
        </in-button>
      </span>
    </DefineKeyActions>
    <template #header>
      <in-page-header description="查看签名密钥，管理轮换和吊销记录。">
        <template #action>
          <in-button
            v-if="readable || unavailable"
            :icon="Refresh"
            :loading="loading"
            :disabled="saving"
            @click="refresh"
          >
            刷新
          </in-button>
        </template>
      </in-page-header>
    </template>
    <template v-if="readable" #tabs>
      <in-biz-tabs-header v-model="activeTab" :tabs="tabs" aria-label="JWT 密钥管理" />
    </template>

    <div v-if="!readable" class="jwt-notice">
      <el-alert
        :closable="false"
        show-icon
        type="warning"
        :title="unavailable ? '权限服务暂不可用，请稍后重试。' : '没有查看 JWT 密钥的权限。'"
      />
    </div>
    <template v-else>
      <div v-if="uncertain.length" class="jwt-notice" role="alert">
        <el-alert title="申请结果尚未确认，请勿重复提交" type="warning" :closable="false" show-icon>
          <div
            v-for="ticket in uncertain"
            :key="ticket.requestId"
            class="flex flex-wrap items-center gap-2"
          >
            <span>{{ ticket.action === "rotate" ? "轮换" : "吊销" }}</span>
            <KeyIdentifier :value="ticket.requestId" label="原工单号" />
            <in-button link type="primary" :loading="checking" @click="lookup(ticket)"
              >查询原工单</in-button
            >
          </div>
          {{ lookupError }}
        </el-alert>
      </div>
      <div v-if="notice" class="jwt-notice" role="alert">
        <el-alert type="warning" show-icon :title="notice" @close="notice = ''" />
      </div>
      <div v-if="failed" class="jwt-notice">
        <el-alert
          :title="forbidden ? '无权读取密钥清单。' : '密钥清单暂时不可用，请刷新重试。'"
          :closable="false"
          show-icon
          type="error"
        />
      </div>
      <div v-else-if="!inventory" class="jwt-notice"><el-skeleton :rows="5" animated /></div>
      <div
        v-else
        class="jwt-tables"
        role="tabpanel"
        :aria-label="activeTab === 'keys' ? '密钥版本' : '最近申请'"
      >
        <in-table
          v-if="activeTab === 'keys'"
          :headers="keyHeaders"
          :data="inventory.keys"
          row-key="kid"
          height="auto"
          density="compact"
        >
          <template #subtitle>
            <div class="jwt-summary">
              <el-tag :type="mode === JwtKeyMode.ReadOnly ? 'info' : 'success'">{{
                summary.label
              }}</el-tag>
              <span>{{ summary.hint }}</span>
              <KeyChangeGuide :mode="mode" />
            </div>
          </template>
          <template #status="{ item }"
            ><in-tag-enum :enum-obj="keyStatus" :value="item.status"
          /></template>
          <template #kid="{ item }">
            <div v-if="compact" class="jwt-row">
              <in-tag-enum :enum-obj="keyStatus" :value="item.status" />
              <KeyActions :item="item" />
            </div>
            <KeyIdentifier :value="item.kid" label="密钥 ID" />
            <div v-if="compact" class="jwt-times">
              <div>签名截止　{{ displayTime(item.expiresAt) }}</div>
              <div>验签保留至　{{ displayTime(item.retireAfter) }}</div>
            </div>
          </template>
          <template #actions="{ item }"><KeyActions :item="item" /></template>
          <template #empty>
            <el-empty :image-size="72" description="本站点还没有签名密钥" />
          </template>
        </in-table>

        <in-table
          v-else
          :headers="ticketHeaders"
          :data="inventory.operations"
          row-key="requestId"
          height="auto"
          density="compact"
        >
          <template #subtitle>显示最近 20 条记录。查看工单可核对执行方式和结果。</template>
          <template #status="{ item }"
            ><in-tag-enum :enum-obj="operationStatus" :value="item.status"
          /></template>
          <template #action="{ item }">{{ item.action === "rotate" ? "轮换" : "吊销" }}</template>
          <template #requestId="{ item }">
            <div v-if="compact" class="jwt-row">
              <span>{{ item.action === "rotate" ? "轮换" : "吊销" }}</span>
              <in-tag-enum :enum-obj="operationStatus" :value="item.status" />
              <in-button type="primary" link @click="showOperation(item)">查看工单</in-button>
            </div>
            <KeyIdentifier :value="item.requestId" label="工单号" />
            <div v-if="compact" class="jwt-times">
              申请时间　{{ displayTime(item.requestedAt) }}
            </div>
          </template>
          <template #details="{ item }">
            <in-button type="primary" link @click="showOperation(item)">查看工单</in-button>
          </template>
          <template #empty>
            <el-empty :image-size="72" description="暂无轮换或吊销申请">
              <in-button link type="primary" @click="activeTab = 'keys'">查看密钥版本</in-button>
            </el-empty>
          </template>
        </in-table>
      </div>

      <ConfirmDialog
        v-if="intent"
        :intent="intent"
        :saving="saving"
        :disabled="loading || pending(intent.key, intent.action)"
        @cancel="intent = undefined"
        @submit="submit"
      />
      <OperationDialog
        v-if="operation"
        :operation="operation"
        :checking="checking"
        :error="lookupError"
        @close="operation = undefined"
        @refresh="lookup(operation)"
      />
    </template>
  </in-page-frame>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Refresh } from "@element-plus/icons-vue";
import { createReusableTemplate, useMediaQuery } from "@vueuse/core";
import { JwtKeyStatus, JwtKeyMode, type JwtKeyInfo } from "@/models/jwtKey";
import { displayTime, keyColumns, keyStatus, operationColumns, operationStatus } from "./table";
import { isPending, useOps } from "./useOps";
import KeyIdentifier from "./components/KeyIdentifier.vue";
import KeyChangeGuide from "./components/KeyChangeGuide.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import OperationDialog from "./components/OperationDialog.vue";

const [DefineKeyActions, KeyActions] = createReusableTemplate<{ item: JwtKeyInfo }>();
const {
  readable,
  unavailable,
  inventory,
  mode,
  loading,
  failed,
  forbidden,
  intent,
  operation,
  uncertain,
  notice,
  saving,
  checking,
  lookupError,
  showAction,
  pending,
  open,
  submit,
  lookup,
  showOperation,
  refresh,
} = useOps();
const summary = computed(() => {
  if (mode.value === JwtKeyMode.Direct)
    return { label: "直接执行", hint: "有对应权限的管理员填写原因并二次确认后，系统立即执行。" };
  if (mode.value === JwtKeyMode.Approval)
    return { label: "独立签批", hint: "轮换和吊销申请需由独立签发端核准。" };
  return {
    label: "仅查看",
    hint:
      inventory.value?.mode === JwtKeyMode.ReadOnly
        ? "本站要求独立签批，尚未接入签发端。"
        : "服务未提供可用的变更方式，请核对 Auth 版本和配置。",
  };
});
const activeTab = ref("keys");
const tabs = computed(() => {
  const count = inventory.value?.operations.filter(isPending).length;
  return [
    { id: "keys", title: "密钥版本" },
    { id: "operations", title: count ? `最近申请（${count} 项待处理）` : "最近申请" },
  ];
});
watch(operation, (ticket) => {
  if (ticket) activeTab.value = "operations";
});
const actionsDisabled = computed(
  () => mode.value === JwtKeyMode.ReadOnly || saving.value || checking.value || loading.value,
);
const compact = useMediaQuery("(max-width: 960px)");
const keyHeaders = computed(() => {
  if (compact.value) return [{ prop: "kid", label: "密钥 ID（kid）" }];
  const hasActions = inventory.value?.keys.some(
    (key) => showAction(key, "rotate") || showAction(key, "revoke"),
  );
  return hasActions
    ? [...keyColumns, { prop: "actions", label: "操作", width: "196", fixed: "right" as const }]
    : keyColumns;
});
const ticketHeaders = computed(() =>
  compact.value ? [{ prop: "requestId", label: "工单号" }] : operationColumns,
);
</script>

<style lang="postcss" scoped>
.jwt-notice {
  padding: var(--in-space-4) var(--in-space-5) 0;
}
.jwt-summary,
.jwt-row {
  @apply flex flex-wrap items-center gap-2;
}
.jwt-times {
  font-size: var(--in-font-size-body);
  color: var(--in-text-color-secondary);
}
.jwt-row {
  margin-bottom: var(--in-space-2);
  justify-content: space-between;
}
.jwt-tables {
  flex: none;
  min-width: 0;
  & :deep(.in-table) {
    flex: none;
    height: auto;
    gap: var(--in-space-3);
  }
  & :deep(.in-table__body) {
    flex: none;
  }
  & :deep(.el-table__empty-text) {
    line-height: var(--in-line-height-body);
  }
  @media (max-width: 960px) {
    & :deep(td .cell) {
      padding-block: var(--in-space-3);
    }
  }
}
</style>
