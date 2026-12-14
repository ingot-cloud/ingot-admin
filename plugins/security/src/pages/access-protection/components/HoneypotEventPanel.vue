<template>
  <div class="security-access-list-panel">
    <in-table
      :loading="paging.fetching.value"
      :data="rows"
      :feedback="feedback"
      :headers="visibleHeaders"
      :table-id="HONEYPOT_TABLE_ID"
      density="compact"
      row-key="eventId"
    >
      <template #title>蜜罐命中</template>
      <template #subtitle>
        展示近 24 小时接收的记录，按接收时间倒序排列。命中不会触发封禁，访问量大时仅记录部分请求。
      </template>
      <template #tools-start>
        <in-table-column-setting
          :headers="honeypotEventHeaders"
          :table-id="HONEYPOT_TABLE_ID"
          @change="privateOnColumnChange"
        />
      </template>
      <template #tools-end>
        <in-button :disabled="!canQuery || paging.fetching.value" @click="privateRefresh">
          刷新记录
        </in-button>
      </template>
      <template #empty>
        <el-empty description="近 24 小时暂无蜜罐命中记录" />
      </template>
      <template #error>
        <el-empty description="暂时无法加载蜜罐命中记录">
          <in-button v-if="canQuery" :loading="paging.fetching.value" @click="privateRetry">
            重试
          </in-button>
        </el-empty>
      </template>
      <template v-if="paging.hasPrev.value || paging.hasNext.value" #pagination>
        <in-cursor-pager
          :page="paging.page.value"
          :size="paging.size.value"
          :page-sizes="[paging.size.value]"
          :has-prev="paging.hasPrev.value"
          :has-next="paging.hasNext.value"
          :disabled="!canQuery || paging.fetching.value"
          @prev="paging.prev"
          @next="paging.next"
        />
      </template>
    </in-table>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import {
  applyColumnSelection,
  useCursorPaging,
  usePermissions,
  type CursorPage,
  type InTableFeedback,
} from "@ingot/admin-core";
import { SecurityAction, useActiveSecurityRead } from "@/hooks/useSecurityTabs";
import { HoneypotEventQueryOptions } from "@/api/security/honeypot.query";
import { AccessProtectionTabEnum } from "@/models/enums";
import type { HoneypotEvent } from "@/models";
import { HONEYPOT_TABLE_ID, honeypotEventHeaders } from "../table/honeypotEventTable";

const permissions = usePermissions();
const active = useActiveSecurityRead(
  SecurityAction.HONEYPOT_EVENT_READ,
  AccessProtectionTabEnum.HONEYPOT_EVENT,
);
const canQuery = computed(() => active.value && permissions.domain === "PLATFORM");
const paging = useCursorPaging<CursorPage<HoneypotEvent>, Record<string, never>>({
  queryOptions: HoneypotEventQueryOptions,
  enabled: canQuery,
});
const feedback = computed<InTableFeedback>(() => {
  if (!canQuery.value) return "unauthorized";
  return paging.query.isError.value ? "error" : "empty";
});
const rows = computed(() => (feedback.value === "empty" ? paging.records.value : []));
const selected = ref<string[]>([]);
const visibleHeaders = computed(() => applyColumnSelection(honeypotEventHeaders, selected.value));

const privateOnColumnChange = (value: string[]): void => {
  selected.value = value;
};
const privateRefresh = (): void => {
  if (canQuery.value && !paging.fetching.value) paging.search();
};
const privateRetry = (): void => {
  if (canQuery.value && !paging.fetching.value) void paging.query.refetch();
};
</script>
