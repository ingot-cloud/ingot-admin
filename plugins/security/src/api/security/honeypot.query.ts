import { toValue, type MaybeRefOrGetter } from "vue";
import { queryOptions } from "@tanstack/vue-query";
import {
  createResourceQueryKeys,
  silentQueryRequest,
  snapshotQueryParams,
  type CursorPage,
  type CursorPagingQueryInput,
} from "@ingot/admin-core";
import type { HoneypotEvent } from "@/models";
import { securityQueryContext } from "./context";
import { GetHoneypotEventsAPI } from "./policy";

const keys = createResourceQueryKeys("security", "honeypot-event");

// 共享分页器保存单个字符串。ISO 时间点和十进制 ID 都不包含竖线，全程保留原始精度。
export function HoneypotEventQueryOptions(
  input: MaybeRefOrGetter<CursorPagingQueryInput<Record<string, never>>>,
) {
  const { cursor } = toValue(input);
  const [cursorReceivedAt, cursorId] = cursor?.split("|") ?? [];
  const params = cursor ? { cursorReceivedAt, cursorId } : undefined;
  return queryOptions({
    queryKey: keys.list(snapshotQueryParams({ ...securityQueryContext(), ...params })),
    gcTime: 0,
    queryFn: async ({ signal }): Promise<CursorPage<HoneypotEvent>> => {
      const { data } = await GetHoneypotEventsAPI(params, silentQueryRequest(signal));
      if (!Array.isArray(data?.items) || typeof data.hasMore !== "boolean") {
        throw new Error("蜜罐命中记录格式异常");
      }
      const { items, hasMore, nextCursorId: id, nextCursorReceivedAt: time } = data;
      if (hasMore && (!time || typeof id !== "string" || !id)) {
        throw new Error("蜜罐命中记录缺少下一页游标");
      }
      return { items, hasMore, nextCursor: hasMore ? `${time}|${id}` : undefined };
    },
  });
}
