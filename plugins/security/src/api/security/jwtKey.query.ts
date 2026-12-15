import { queryOptions } from "@tanstack/vue-query";
import { createResourceQueryKeys, silentQueryRequest } from "@ingot/admin-core";
import { securityQueryContext } from "./context";
import { JwtKeyInventoryAPI, JwtKeyOperationAPI } from "./jwtKey";

export const jwtKeyQueries = createResourceQueryKeys("security", "jwt-key");

const options = {
  staleTime: 0,
  gcTime: 0,
  retry: false,
  networkMode: "always" as const,
  meta: { skipGlobalError: true },
};

export function JwtKeyInventoryQueryOptions() {
  return queryOptions({
    ...options,
    queryKey: jwtKeyQueries.list(securityQueryContext()),
    queryFn: async ({ signal }) => {
      const { data } = await JwtKeyInventoryAPI(silentQueryRequest(signal));
      if (
        typeof data?.managed !== "boolean" ||
        !Array.isArray(data.keys) ||
        !Array.isArray(data.operations)
      ) {
        throw new Error("密钥清单不可用");
      }
      return data;
    },
  });
}

export function JwtKeyOperationQueryOptions(requestId: string) {
  return queryOptions({
    ...options,
    queryKey: [...jwtKeyQueries.detail(requestId), securityQueryContext()],
    queryFn: async ({ signal }) => {
      const { data } = await JwtKeyOperationAPI(requestId, silentQueryRequest(signal));
      if (data?.requestId !== requestId) throw new Error("工单号不匹配");
      return data;
    },
  });
}
