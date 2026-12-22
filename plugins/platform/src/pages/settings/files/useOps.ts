import { computed, ref, watch, onScopeDispose } from "vue";
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import {
  FileOperationAPI,
  fileReceiptScope,
  fileWriteDeclined,
  isApiError,
  useCapabilities,
  createResourceQueryKeys,
  Message,
  type R,
} from "@ingot/admin-core";
import type {
  Capabilities,
  BatchResult,
  Filters,
  ManagedFile,
  FilePatch,
  PolicyDraft,
  PolicyFields,
  PolicyDetail,
} from "@/models/files";
const keys = createResourceQueryKeys("platform", "file-center");
export const permission = (name: string, resource = "object") =>
  "iam-platform:file-" + resource + ":" + name.toLowerCase();
export const allows = (item: Capabilities | undefined, name: string, resource = "object") =>
  !!item?.operations.includes(permission(name, resource));
export const clean = (input: Filters) =>
  Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined && v !== ""));
export function policyDraft(original: PolicyDetail, value: PolicyFields): PolicyDraft {
  const draft: PolicyDraft = { expectedVersion: original.version };
  for (const key of Object.keys(value) as (keyof PolicyFields)[]) {
    if (JSON.stringify(value[key]) !== JSON.stringify(original[key]))
      Object.assign(draft, { [key]: value[key] ?? null });
  }
  return draft;
}
export function fileDraft(
  row: ManagedFile,
  overrides: FilePatchFields,
  reason: string,
  policy?: { id: string; version: string },
): FilePatch {
  const patch: FilePatch = {
    expectedVersion: row.version,
    expectedPolicyVersion: row.policyVersion,
    reason,
  };
  for (const key of ["access", "accessibleFrom", "accessibleUntil"] as const) {
    if ((row.overrides[key] ?? null) !== (overrides[key] ?? null))
      Object.assign(patch, { [key]: overrides[key] ?? null });
  }
  if (policy && policy.id !== row.policyId) {
    patch.policyId = policy.id;
    patch.targetPolicyVersion = policy.version;
  }
  return patch;
}
type FilePatchFields = Pick<FilePatch, "access" | "accessibleFrom" | "accessibleUntil">;

let nextReadEpoch = 0;

export function useFileQuery<T>(
  label: string,
  params: () => Filters,
  enabled: () => boolean,
  load: (q: Filters, signal: AbortSignal) => Promise<Pick<R<T>, "data">>,
) {
  const { contextEpoch, version, unavailable } = useCapabilities();
  const allowed = computed(() => !unavailable.value && enabled());
  // 停用查询不会取消已有请求。恢复资格后不能复用停用前的结果或在途 Promise。
  const readEpoch = ref(0);
  watch(
    allowed,
    (active) => {
      if (!active) readEpoch.value = ++nextReadEpoch;
    },
    { flush: "sync" },
  );
  const query = useQuery(
    computed(() => {
      const q = clean(params());
      return {
        queryKey: [
          ...keys.all,
          contextEpoch.value,
          version.value,
          label,
          q,
          readEpoch.value,
        ] as const,
        enabled: allowed.value,
        meta: { fileView: label },
        retry: false as const,
        staleTime: 0,
        gcTime: 0,
        refetchOnWindowFocus: false,
        queryFn: ({ signal }: { signal: AbortSignal }) => load(q, signal).then((r) => r.data),
      };
    }),
  );
  // SYSTEM 的常规能力版本可能保持不变，重新进入窗口时要向服务端核对逐项授权。
  let refreshing = false;
  const refreshVisible = () => {
    if (document.hidden || !allowed.value || refreshing) return;
    refreshing = true;
    queueMicrotask(() => {
      refreshing = false;
    });
    // 首次读取尚无 data 时，refetch 也会合并到旧请求。换键让旧响应失去订阅者。
    if (query.isFetching.value) readEpoch.value = ++nextReadEpoch;
    else void query.refetch({ cancelRefetch: false });
  };
  window.addEventListener("focus", refreshVisible);
  document.addEventListener("visibilitychange", refreshVisible);
  onScopeDispose(() => {
    window.removeEventListener("focus", refreshVisible);
    document.removeEventListener("visibilitychange", refreshVisible);
  });
  const error = computed(() =>
    !allowed.value
      ? "没有访问权限"
      : query.isError.value
        ? isApiError(query.error.value) && [401, 403, 404].includes(query.error.value.status ?? 0)
          ? "没有权限或记录已不可见"
          : "暂时无法获取数据"
        : "",
  );
  return {
    data: computed(() => (error.value ? undefined : query.data.value)),
    error,
    busy: query.isFetching,
    retry: () => (allowed.value ? query.refetch() : undefined),
  };
}

// 单标签页只保存操作号，不保存命令、目标、授权快照或地址。
const receiptVersion = ref(0);
const submitting = new Set<string>();
function receipts(scope: string | undefined) {
  try {
    const raw: unknown = JSON.parse(scope ? (sessionStorage.getItem(scope) ?? "[]") : "[]");
    return Array.isArray(raw)
      ? raw.filter((id): id is string => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id))
      : [];
  } catch {
    return [];
  }
}
function remember(scope: string | undefined, id: string, add: boolean) {
  if (!scope) return;
  try {
    const ids = receipts(scope).filter((x) => x !== id);
    if (add) ids.push(id);
    if (ids.length) sessionStorage.setItem(scope, JSON.stringify(ids));
    else sessionStorage.removeItem(scope);
    receiptVersion.value++;
  } catch {
    /* 浏览器禁用存储时仍可在原弹窗核对。 */
  }
}
type CommitSource = "submit" | "lookup";
export function useFileMutation(
  onCommitted?: (source: CommitSource) => void,
  resource?: "storage" | "share",
) {
  const client = useQueryClient();
  const { contextEpoch, version, unavailable } = useCapabilities();
  const busy = ref(false);
  const recoveredShare = ref("");
  const pending = ref("");
  const history = computed(() => {
    void receiptVersion.value;
    void contextEpoch.value;
    return unavailable.value
      ? []
      : receipts(fileReceiptScope()).filter((id) => !submitting.has(id));
  });
  let epoch = 0;
  const reset = () => {
    epoch++;
    recoveredShare.value = "";
    pending.value = "";
    busy.value = false;
  };
  watch([contextEpoch, version, unavailable], reset, { flush: "sync" });
  onScopeDispose(reset);
  // 分享写入只改变分享记录和审计。并发重读文件与引用遇到限流会卸载首次展示链接的弹窗。
  const refresh = () =>
    client.invalidateQueries({
      queryKey: keys.all,
      predicate:
        resource === "share"
          ? (query) => ["shares", "own-share", "audit"].includes(String(query.meta?.fileView))
          : undefined,
    });
  async function committed(at: number, source: CommitSource) {
    // 终态已确定，后续视图刷新失败不能把已提交的操作变成未决单。
    try {
      onCommitted?.(source);
      await refresh();
    } catch {
      if (at === epoch) Message.warning("操作已提交，数据刷新失败，请手动刷新");
    }
  }
  async function lookup(id: string) {
    if (busy.value || unavailable.value || !history.value.includes(id)) return;
    pending.value = id;
    return reconcile();
  }
  async function reconcile() {
    if (!pending.value || busy.value || unavailable.value) return;
    const id = pending.value;
    const at = epoch;
    const scope = fileReceiptScope();
    // 权限刷新后，同一身份可以再次核对同一操作号。旧查询不能消费新查询的回执。
    const current = () => at === epoch && pending.value === id && scope === fileReceiptScope();
    busy.value = true;
    try {
      const result = (
        await FileOperationAPI<{ shareId?: string; jobId?: string; items?: BatchResult["items"] }>(
          id,
        )
      ).data;
      if (!current()) return;
      if (result.requestId !== id || !["PENDING", "COMMITTED", "FAILED"].includes(result.state)) {
        Message.warning("结果待核对，请保留操作号");
        return;
      }
      if (result.state === "PENDING") {
        Message.warning("操作仍在处理中");
        return;
      }
      remember(scope, id, false);
      pending.value = "";
      if (result.state === "COMMITTED") {
        Message.success("原操作已提交，请核对最新数据");
        await committed(at, "lookup");
        if (at !== epoch) return;
        recoveredShare.value = result.result?.shareId ?? "";
        return {
          ...(recoveredShare.value ? { shareId: recoveredShare.value } : {}),
          jobId: result.result?.jobId,
          ...(result.result?.items ? { items: result.result.items } : {}),
        };
      }
      Message.warning("原操作失败，请刷新后重试");
    } catch {
      if (current()) Message.warning("结果待核对，请保留操作号");
    } finally {
      if (at === epoch) busy.value = false;
    }
  }
  async function run<T>(call: (key: string) => Promise<R<T>>) {
    if (busy.value || pending.value || unavailable.value) return;
    const key = crypto.randomUUID(),
      at = epoch;
    const scope = fileReceiptScope();
    busy.value = true;
    submitting.add(key);
    remember(scope, key, true);
    try {
      const response = await call(key);
      if (at !== epoch) return;
      // 刷新可能关闭弹窗。已收到当前身份的成功回执，先移除待核对记录。
      remember(scope, key, false);
      await committed(at, "submit");
      if (at !== epoch) return;
      return response.data;
    } catch (e) {
      if (fileWriteDeclined(e)) {
        remember(scope, key, false);
        return;
      }
      if (at !== epoch) return;
      if (isApiError(e) && e.status && e.status < 500 && ![408, 429].includes(e.status)) {
        if (resource === "storage" && [409, 413].includes(e.status)) {
          pending.value = key;
          Message.warning(
            e.status === 413
              ? "容量不足，请核对已用、预留和上限"
              : "版本冲突或空间仍在使用，请核对原单",
          );
          await refresh();
          return;
        }
        remember(scope, key, false);
        if (e.status === 409) {
          Message.warning("记录已变更或正在使用，请核对后再操作");
          await refresh();
        }
      } else {
        pending.value = key;
        Message.warning("操作结果未知，请按原操作号核对");
      }
    } finally {
      submitting.delete(key);
      receiptVersion.value++;
      if (at === epoch) busy.value = false;
    }
  }
  return { recoveredShare, run, busy, pending, reconcile, refresh, history, lookup };
}
