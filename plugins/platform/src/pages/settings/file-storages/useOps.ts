import { computed, ref, watch } from "vue";
import { useCapabilities, type PageChangeParams } from "@ingot/admin-core";
import type { Storage, StoragePatch, StorageQuota, QuotaInput } from "@/models/files";
import { allows, permission } from "../files/useOps";

export const validAlias = (value: string) =>
  /^[a-z][a-z0-9_-]{0,63}$/.test(value) && value !== "primary";
export const validBytes = (value?: number | null): value is number =>
  value !== undefined && value !== null && Number.isSafeInteger(value) && value >= 0;

export function storagePatch(
  row: Storage,
  name: string,
  status: Storage["status"],
  limit: number | undefined,
  reason: string,
) {
  const patch: StoragePatch = { expectedVersion: row.version, reason: reason.trim() };
  if (row.name !== name.trim()) patch.name = name.trim();
  if (row.status !== status) patch.status = status;
  if (row.quotaBytes !== limit) patch.quotaBytes = limit ?? null;
  return patch;
}

export function quotaInput(
  owner: Pick<StorageQuota, "tenantId" | "version">,
  limitBytes: number,
  reason: string,
): QuotaInput {
  return {
    ...(owner.tenantId ? { tenantId: owner.tenantId } : {}),
    expectedVersion: owner.version,
    limitBytes,
    reason: reason.trim(),
  };
}

export function useStorageRights() {
  const { hasAction, unavailable } = useCapabilities();
  return (row: Storage | undefined, action: string) =>
    !unavailable.value &&
    hasAction(permission(action, "storage")) &&
    allows(row, action, "storage");
}

export function usePager() {
  const page = ref(1);
  const size = ref(20);
  const params = computed(() => ({ page: page.value, pageSize: size.value }));
  const info = (total?: string) => ({
    current: page.value,
    size: size.value,
    total: Number(total ?? 0),
  });
  const reset = () => {
    page.value = 1;
  };
  function track(total: () => string | undefined) {
    watch(total, (value) => {
      if (value !== undefined)
        page.value = Math.min(page.value, Math.max(1, Math.ceil(Number(value) / size.value)));
    });
  }
  return {
    params,
    info,
    reset,
    track,
    current: (e: PageChangeParams) => {
      page.value = e.value;
    },
    resize: (e: PageChangeParams) => {
      size.value = e.value;
      reset();
    },
  };
}
