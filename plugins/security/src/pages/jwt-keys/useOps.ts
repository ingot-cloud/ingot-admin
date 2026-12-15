import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import {
  isApiError,
  queryAdminData,
  refreshSessionPermissions,
  silentQueryRequest,
  useCapabilities,
  usePermissions,
} from "@ingot/admin-core";
import {
  JwtKeyInventoryQueryOptions,
  JwtKeyOperationQueryOptions,
  jwtKeyQueries,
} from "@/api/security/jwtKey.query";
import { SubmitJwtKeyAPI } from "@/api/security/jwtKey";
import { SecurityAction } from "@/models/securityActions";
import {
  JwtKeyMode,
  JwtKeyStatus,
  JwtOperationStatus,
  type JwtKeyAction,
  type JwtKeyCommand,
  type JwtKeyInfo,
  type JwtKeyIntent,
  type JwtKeyOperation,
} from "@/models/jwtKey";

export function validReason(reason: string) {
  const text = reason.trim();
  return (
    text.length > 0 &&
    text.length <= 200 &&
    !Array.from(text).some((c) => {
      const code = c.charCodeAt(0);
      return code < 32 || (code >= 127 && code <= 159);
    })
  );
}

export function requiredConfirmation({ action, mode }: JwtKeyIntent) {
  if (action === "revoke") return "确认吊销";
  return mode === JwtKeyMode.Direct ? "确认轮换" : undefined;
}

export function isPending(op: JwtKeyOperation) {
  return op.status === JwtOperationStatus.Pending || op.status === JwtOperationStatus.Replacing;
}

type Ticket = Pick<JwtKeyOperation, "action" | "requestId" | "kid">;

export function useOps() {
  const permissions = usePermissions();
  const { hasAction, unavailable } = useCapabilities();
  const client = useQueryClient();
  const readable = computed(
    () => permissions.domain === "PLATFORM" && hasAction(SecurityAction.JWT_KEY_READ),
  );
  const query = useQuery(
    computed(() => ({
      ...JwtKeyInventoryQueryOptions(),
      enabled: readable.value,
    })),
  );
  const inventory = computed(() =>
    readable.value && !query.isError.value ? query.data.value : undefined,
  );
  // 旧服务只支持签批，必须收到明确且一致的 DIRECT 才能直接执行。
  const mode = computed(() => {
    const current = inventory.value;
    if (current?.managed === false && current.mode === JwtKeyMode.Direct) return JwtKeyMode.Direct;
    if (
      current?.managed === true &&
      (current.mode === undefined || current.mode === JwtKeyMode.Approval)
    )
      return JwtKeyMode.Approval;
    return JwtKeyMode.ReadOnly;
  });
  const intent = shallowRef<JwtKeyIntent>();
  const operation = shallowRef<JwtKeyOperation>();
  const uncertain = ref<Ticket[]>([]);
  const notice = ref("");
  const checking = ref(false);
  const lookupError = ref("");
  const saving = ref(false);
  let generation = 0;

  // 身份改变时连同提交中的草稿、未知结果和迟到响应一起隔离。
  function clearContext() {
    generation++;
    intent.value = operation.value = undefined;
    uncertain.value = [];
    checking.value = saving.value = false;
    lookupError.value = notice.value = "";
    client.removeQueries({ queryKey: jwtKeyQueries.all });
  }
  watch([readable, () => permissions.contextEpoch, () => permissions.memberId], clearContext, {
    flush: "sync",
  });
  onScopeDispose(() => {
    generation++;
  });

  // 只读站点向有权限的用户展示置灰操作，发起和提交时仍要核对站点与最新版本。
  function showAction(key: JwtKeyInfo, action: JwtKeyAction) {
    if (!readable.value) return false;
    if (action === "rotate")
      return key.status === JwtKeyStatus.Signing && hasAction(SecurityAction.JWT_KEY_ROTATE);
    return (
      (key.status === JwtKeyStatus.Signing || key.status === JwtKeyStatus.Verify) &&
      hasAction(SecurityAction.JWT_KEY_REVOKE)
    );
  }

  function allowed(key: JwtKeyInfo, action: JwtKeyAction) {
    const current = inventory.value;
    return Boolean(
      current &&
      mode.value !== JwtKeyMode.ReadOnly &&
      showAction(key, action) &&
      current.keys.some((k) => k.kid === key.kid && k.status === key.status),
    );
  }

  function pending(key: JwtKeyInfo, action: JwtKeyAction) {
    const same = (ticket: Ticket) => ticket.kid === key.kid && ticket.action === action;
    return (
      uncertain.value.some(same) ||
      Boolean(inventory.value?.operations.some((op) => same(op) && isPending(op)))
    );
  }

  function open(key: JwtKeyInfo, action: JwtKeyAction) {
    if (
      saving.value ||
      checking.value ||
      query.isFetching.value ||
      !allowed(key, action) ||
      pending(key, action)
    )
      return;
    notice.value = "";
    intent.value = { key, action, mode: mode.value };
  }

  watch(
    () =>
      intent.value &&
      intent.value.mode === mode.value &&
      allowed(intent.value.key, intent.value.action),
    (valid) => {
      if (!valid) intent.value = undefined;
    },
  );

  async function refresh() {
    if (unavailable.value) {
      // 恢复权限后由 enabled 驱动首次查询。
      await refreshSessionPermissions().catch(() => undefined);
      return;
    }
    if (readable.value) await query.refetch();
  }

  function recheckPermissions() {
    void refreshSessionPermissions({ refreshMenusIfVersionChanged: true }).catch(() => undefined);
  }
  watch(query.error, (error) => {
    if (error?.status === 403) {
      operation.value = undefined;
      uncertain.value = [];
      recheckPermissions();
    }
  });

  function showOperation(row: JwtKeyOperation) {
    if (!readable.value) return;
    lookupError.value = "";
    operation.value = row;
    uncertain.value = uncertain.value.filter((ticket) => ticket.requestId !== row.requestId);
  }

  // 断线和服务异常只能查询原工单。查不到时仍保留编号，避免静默重复发起。
  async function lookup(ticket: Ticket) {
    if (!readable.value || checking.value) return;
    const current = generation;
    checking.value = true;
    lookupError.value = "";
    try {
      const row = await queryAdminData<JwtKeyOperation>(
        JwtKeyOperationQueryOptions(ticket.requestId),
      );
      if (current !== generation) return;
      if (row.kid !== ticket.kid || row.action !== ticket.action) throw new Error("操作不匹配");
      showOperation(row);
      void refresh();
    } catch (error) {
      if (current !== generation) return;
      if (isApiError(error) && error.status === 403) {
        operation.value = undefined;
        uncertain.value = [];
        notice.value = "无权查看工单，请核对权限。";
        recheckPermissions();
        return;
      }
      lookupError.value =
        isApiError(error) && error.status === 404
          ? "暂未找到原工单，请保留工单号并稍后再查。"
          : "暂时无法核实进度，请稍后查询原工单。";
    } finally {
      if (current === generation) checking.value = false;
    }
  }

  const staleIntent = new Error("密钥或权限已变化");
  const mutation = useMutation({
    retry: false,
    gcTime: 0,
    networkMode: "always",
    meta: { skipGlobalError: true },
    mutationFn: ({
      draft,
      command,
      source,
    }: {
      draft: JwtKeyIntent;
      command: JwtKeyCommand;
      source: number;
    }) => {
      // Mutation 可能延后到下个微任务才派发，不能把旧操作绑定到新身份。
      if (source !== generation) throw new Error("身份已变化");
      if (mode.value !== draft.mode || !allowed(draft.key, draft.action)) throw staleIntent;
      return SubmitJwtKeyAPI(draft.action, command, silentQueryRequest());
    },
  });

  async function submit(reason: string, confirmation: string) {
    const draft = intent.value;
    if (!draft || saving.value || checking.value || query.isFetching.value || !validReason(reason))
      return;
    const { key, action } = draft;
    const required = requiredConfirmation(draft);
    if (
      !allowed(key, action) ||
      pending(key, action) ||
      draft.mode !== mode.value ||
      (required && confirmation !== required)
    )
      return;
    const current = generation;
    const ticket: Ticket = { action, requestId: crypto.randomUUID(), kid: key.kid };
    const command: JwtKeyCommand = {
      requestId: ticket.requestId,
      kid: key.kid,
      reason: reason.trim(),
    };
    if (required) command.confirmation = required;
    if (draft.mode === JwtKeyMode.Direct) {
      command.mode = draft.mode;
      command.expectedStatus = key.status;
    }
    saving.value = true;
    try {
      const { data } = await mutation.mutateAsync({ draft, command, source: current });
      if (current !== generation) return;
      if (data?.requestId !== ticket.requestId || data.action !== action || data.kid !== key.kid) {
        throw new Error("工单与原申请不一致");
      }
      showOperation(data);
      void refresh();
    } catch (error) {
      if (current !== generation) return;
      if (error === staleIntent) {
        notice.value = "密钥或权限已变化，操作未发送，请重新核对清单。";
        void refresh();
        return;
      }
      const status = isApiError(error) ? error.status : undefined;
      if (status === 400 || status === 409 || status === 403 || status === 401) {
        if (status === 403) recheckPermissions();
        notice.value =
          status === 409
            ? "执行方式、密钥版本或工单已变化，请核对最新清单。"
            : status === 400
              ? "申请内容有误，请核对密钥和操作原因。"
              : "当前身份无权执行此操作。";
        void refresh();
      } else {
        uncertain.value.push(ticket);
        intent.value = undefined;
        await lookup(ticket);
      }
    } finally {
      if (current === generation) {
        intent.value = undefined;
        saving.value = false;
        mutation.reset();
      }
    }
  }

  return {
    readable,
    unavailable,
    inventory,
    mode,
    loading: query.isFetching,
    failed: query.isError,
    forbidden: computed(() => query.error.value?.status === 403),
    intent,
    operation,
    uncertain,
    notice,
    saving,
    checking,
    lookupError,
    showAction,
    allowed,
    pending,
    open,
    submit,
    lookup,
    showOperation,
    refresh,
  };
}
