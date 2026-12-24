<template>
  <in-table
    :loading="paging.fetching.value"
    :data="records"
    :headers="visibleHeaders"
    :table-id="TABLE_ID"
    :feedback="feedback"
    density="compact"
    :row-key="rowKeyOf"
  >
    <template v-if="canRead" #tools-start>
      <div v-if="canSelectActor" class="w-220px">
        <biz-tenant-member-select
          v-if="domain === AuthorizationDomain.TENANT"
          :model-value="paging.condition.actorMemberId || ''"
          closable
          placeholder="请选择操作者"
          title="选择操作者"
          :load-members="loadActorMembers"
          @update:model-value="privateSetActor"
        />
        <BizAuditMemberFilter
          v-else
          :member-id="paging.condition.actorMemberId"
          :load-members="loadActorMembers"
          @change="setActor"
        />
      </div>
      <el-tag v-if="lockedLabel" closable @close="emit('clear-target')">{{ lockedLabel }}</el-tag>
      <in-filter-panel :active-count="extraFilterCount" :width="FILTER_PANEL_WIDTH">
        <in-picker v-model="changeFilter" label="变更类型" :options="changeOptions" />
        <in-picker
          v-if="!locked"
          v-model="targetTypeFilter"
          label="对象类型"
          :options="targetOptions"
        />
        <el-date-picker
          v-model="timeRange"
          type="datetimerange"
          class="w-full!"
          clearable
          start-placeholder="开始时间"
          end-placeholder="结束时间"
          range-separator="至"
        />
        <span class="text-12px text-[var(--in-text-color-secondary)]"
          >包含开始时间，不包含结束时间</span
        >
        <template #footer><in-button @click="resetExtraFilters">重置</in-button></template>
      </in-filter-panel>
      <in-table-column-setting
        :headers="tableHeaders"
        :table-id="TABLE_ID"
        @change="privateOnColumnChange"
      />
    </template>
    <template v-if="canRead && retentionText" #tools-end>
      <span class="retention">{{ retentionText }}</span>
    </template>
    <template #timestamp="{ item }">{{ formatDateTime(item.record.timestamp) }}</template>
    <template #actor="{ item }">
      <BizAuditActor
        :name="auditActor(item.record, references)"
        :member-id="visibleMemberId(item.record)"
      />
    </template>
    <template #changeType="{ item }">
      <biz-iam-record-link
        v-if="action"
        :action="action"
        :capabilities="item.capabilities"
        @click="openDetail(item)"
      >
        {{ auditChange(item.record) }}
      </biz-iam-record-link>
    </template>
    <template #target="{ item }">{{ auditTarget(item.record, references) }}</template>
    <template #changeSummary="{ item }">
      <el-tooltip placement="top" :show-after="400">
        <template #content>
          <div class="max-w-420px whitespace-pre-line break-words">
            {{ auditSummaryLines(item.record, references) }}
          </div>
        </template>
        <span class="block truncate">{{ auditSummary(item.record, references) }}</span>
      </el-tooltip>
    </template>
    <template #error>
      <el-empty :description="`暂时无法加载${title}`">
        <in-button v-if="canRead" @click="paging.search">重试</in-button>
      </el-empty>
    </template>
    <template #unauthorized><el-empty :description="`没有查看${title}的权限`" /></template>
    <template v-if="showPager" #pagination>
      <in-cursor-pager
        :page="paging.page.value"
        :size="paging.size.value"
        :has-prev="paging.hasPrev.value"
        :has-next="paging.hasNext.value"
        :disabled="paging.fetching.value"
        :page-sizes="AUDIT_PAGE_SIZES"
        @prev="paging.prev"
        @next="paging.next"
        @size-change="paging.changeSize"
      />
    </template>
  </in-table>
  <AuditDetailDrawer v-model="detailVisible" :entry="detail?.record" :references="references" />
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { formatDateTime } from "@ingot/shared";
import { applyColumnSelection, withAllPickerOption, useCapabilities } from "@ingot/admin-core";
import {
  AuthorizationDomain,
  IamAction,
  useAuditChangeTypeEnum,
  type AuditEntry,
  AuditReferenceState,
  type ResourceDetail,
} from "../../models/iam";
import { tableHeaders, AUDIT_PAGE_SIZES } from "./table";
import { useOps, type AuditOptions } from "./useOps";
import {
  AUDIT_RESOURCE_LABELS,
  PLATFORM_AUDIT_TARGETS,
  TENANT_AUDIT_TARGETS,
  auditActor,
  auditChange,
  auditSummary,
  auditSummaryLines,
  auditTarget,
} from "./display";
import { referenceKey, referenceText, referenceTypeOfTarget } from "./references";
import AuditDetailDrawer from "./components/AuditDetailDrawer.vue";
import BizIamRecordLink from "../BizIamRecordLink.vue";
import BizTenantMemberSelect from "../BizTenantMemberSelect.vue";
import BizAuditMemberFilter from "./BizAuditMemberFilter.vue";
import BizAuditActor from "./BizAuditActor.vue";

/** 时间范围需要比默认 320px 更宽，避免筛选浮层出现横向滚动。 */
const FILTER_PANEL_WIDTH = 480;
const props = defineProps<AuditOptions>();
const { hasAction } = useCapabilities();
const canSelectActor = computed(() =>
  hasAction(
    props.domain === AuthorizationDomain.PLATFORM
      ? IamAction.PLATFORM_MEMBER_READ
      : IamAction.TENANT_MEMBER_READ,
  ),
);
const emit = defineEmits<{ "clear-target": [] }>();
const TABLE_ID = `iam-${props.domain.toLowerCase()}-authorization-audit`;
const {
  paging,
  title,
  records,
  references,
  feedback,
  canRead,
  action,
  changeFilter,
  targetTypeFilter,
  timeRange,
  extraFilterCount,
  resetExtraFilters,
  setActor,
  locked,
  detail,
  detailVisible,
  openDetail,
} = useOps(props);
const changeEnum = useAuditChangeTypeEnum();
const changeOptions = computed(() => withAllPickerOption(changeEnum.getOptions()));
const targetOptions = computed(() =>
  withAllPickerOption(
    (props.domain === AuthorizationDomain.TENANT
      ? TENANT_AUDIT_TARGETS
      : PLATFORM_AUDIT_TARGETS
    ).map((value) => ({ value, label: AUDIT_RESOURCE_LABELS[value] || value })),
  ),
);
const visibleMemberId = (entry: AuditEntry) =>
  references.value[referenceKey("member", entry.actor.memberId)]?.state ===
  AuditReferenceState.VISIBLE
    ? entry.actor.memberId
    : undefined;
const showPager = computed(
  () =>
    canRead.value &&
    feedback.value !== "error" &&
    feedback.value !== "unauthorized" &&
    (records.value.length > 0 || paging.hasPrev.value || paging.hasNext.value),
);
const lockedLabel = computed(() => {
  const target = locked.value;
  if (!target) return "";
  const typeLabel = AUDIT_RESOURCE_LABELS[target.type] || target.type;
  const refType = referenceTypeOfTarget(target.type);
  const found = refType ? references.value[referenceKey(refType, target.id)] : undefined;
  return found
    ? `已限定对象：${typeLabel} · ${referenceText(refType || target.type, found)}`
    : `已限定对象：${typeLabel}`;
});
const selectedColumns = ref<string[]>([]);
const visibleHeaders = computed(() => applyColumnSelection(tableHeaders, selectedColumns.value));
const privateOnColumnChange = (columns: string[]): void => {
  selectedColumns.value = columns;
};
const privateSetActor = (value: string | string[]): void => {
  const id = Array.isArray(value) ? value[0] : value;
  setActor(id || undefined);
};
const rowKeyOf = (row: ResourceDetail<AuditEntry>): string => row.record.id;
const retentionText = computed(() => {
  const policy = paging.data.value?.retention;
  if (!policy) return "";
  if (!policy.enabled) return "自动归档与清理已暂停";
  if (!policy.onlineDays) return "在线永久保留";
  const archive = policy.archiveDays ? `再保留 ${policy.archiveDays} 天` : "永久保留";
  return `在线 ${policy.onlineDays} 天，归档后${archive}`;
});
</script>
<style scoped>
.retention {
  color: var(--in-text-color-secondary);
  font-size: 13px;
}
</style>
