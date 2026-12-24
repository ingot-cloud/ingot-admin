import { computed, ref, watch } from "vue";
import { useCapabilities, type R } from "@ingot/admin-core";
import { AUDIT_PAGE_SIZES } from "@ingot/admin-common";
import type { Filters } from "@/models/files";
import { useFileQuery } from "../files/useOps";

/** 保留文件查询的身份隔离和撤权刷新，文件、详情与汇总共用同一套翻页行为。 */
export function useAuditPage<T extends { nextCursor?: string }>(
  label: string,
  filters: () => Filters,
  allowed: () => boolean,
  load: (q: Filters, signal: AbortSignal) => Promise<R<T>>,
) {
  const { contextEpoch, version, unavailable } = useCapabilities();
  const size = ref(AUDIT_PAGE_SIZES[0]);
  const stack = ref<string[]>([]);
  const condition = computed(filters);
  watch([condition, size, contextEpoch, version, unavailable], () => (stack.value = []), {
    flush: "sync",
  });
  const query = useFileQuery(
    label,
    () => ({ ...condition.value, cursor: stack.value[stack.value.length - 1], limit: size.value }),
    allowed,
    load,
  );
  const pager = computed(() => ({
    page: stack.value.length + 1,
    size: size.value,
    pageSizes: AUDIT_PAGE_SIZES,
    hasPrev: !!stack.value.length,
    hasNext: !!query.data.value?.nextCursor,
    disabled: query.busy.value,
    onPrev: () => stack.value.pop(),
    onNext: () => {
      const cursor = query.data.value?.nextCursor;
      if (cursor) stack.value.push(cursor);
    },
    onSizeChange: (value: number) => {
      size.value = value;
    },
  }));
  return { ...query, pager };
}
