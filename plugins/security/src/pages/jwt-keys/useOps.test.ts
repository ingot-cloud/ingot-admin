// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, h, nextTick, reactive } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import {
  JwtKeyMode,
  JwtKeyStatus,
  JwtOperationStatus,
  type JwtKeyCommand,
  type JwtKeyInventory,
  type JwtKeyOperation,
} from "@/models/jwtKey";
import { SecurityAction } from "@/models/securityActions";
import { useOps, validReason } from "./useOps";

const request = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const refreshPermissions = vi.hoisted(() => vi.fn(async () => undefined));
const permissions = reactive({
  domain: "PLATFORM",
  memberId: "1",
  contextEpoch: 1,
  unavailable: false,
  codes: [] as string[],
});
let client: QueryClient;

vi.mock("@ingot/admin-core", async () => ({
  ...(await import("../../../../../packages/admin-core/src/query/keys")),
  ...(await import("../../../../../packages/admin-core/src/query/request")),
  usePermissions: () => permissions,
  useCapabilities: () => ({
    unavailable: computed(() => permissions.unavailable),
    hasAction: (code: string) => !permissions.unavailable && permissions.codes.includes(code),
  }),
  request,
  queryAdminData: (options: object) => client.query(options),
  refreshSessionPermissions: refreshPermissions,
  isApiError: (value: unknown) => value instanceof Error && "status" in value,
}));

const root = "/api/auth/platform/jwt-keys";
const active = {
  kid: "current",
  status: JwtKeyStatus.Signing,
  expiresAt: "2027-01-01T00:00:00Z",
  retireAfter: null,
};
const historical = { ...active, kid: "past", status: JwtKeyStatus.Verify };
const standby = { ...active, kid: "next", status: JwtKeyStatus.Prepared, expiresAt: null };
const inventory = (managed = true, operations: JwtKeyOperation[] = []): JwtKeyInventory => ({
  managed,
  keys: [active, historical, standby],
  operations,
});
function operation(command: JwtKeyCommand): JwtKeyOperation {
  return {
    mode: command.mode,
    action: command.confirmation === "确认吊销" ? "revoke" : "rotate",
    status:
      command.mode === JwtKeyMode.Direct ? JwtOperationStatus.Applied : JwtOperationStatus.Pending,
    requestId: command.requestId,
    kid: command.kid,
    targetKid: command.confirmation === "确认吊销" ? null : standby.kid,
    requestedAt: "2026-12-15T00:00:00Z",
    expiresAt: "2026-12-16T00:00:00Z",
  };
}
const failure = (status: number) => Object.assign(new Error("请求失败"), { status });
let unmount: () => void;
async function setup() {
  let ops!: ReturnType<typeof useOps>;
  const wrapper = mount(
    defineComponent({
      setup() {
        ops = useOps();
        return () => h("div");
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  );
  unmount = () => wrapper.unmount();
  await flushPromises();
  return ops;
}

beforeEach(() => {
  client = new QueryClient();
  permissions.domain = "PLATFORM";
  permissions.memberId = "1";
  permissions.contextEpoch = 1;
  permissions.unavailable = false;
  permissions.codes = [
    SecurityAction.JWT_KEY_READ,
    SecurityAction.JWT_KEY_ROTATE,
    SecurityAction.JWT_KEY_REVOKE,
  ];
  request.get.mockReset().mockResolvedValue({ data: inventory() });
  request.post.mockReset().mockImplementation(async (_url: string, command: JwtKeyCommand) => ({
    data: operation(command),
  }));
  refreshPermissions.mockClear();
});

afterEach(() => {
  unmount?.();
  client.clear();
});

describe("JWT 密钥管理", () => {
  it("阻止租户和无查看权限的用户查询，权限恢复后按身份重新读取", async () => {
    permissions.domain = "TENANT";
    const ops = await setup();
    expect(request.get).not.toHaveBeenCalled();
    permissions.codes = [SecurityAction.JWT_KEY_ROTATE];
    permissions.domain = "PLATFORM";
    await flushPromises();
    expect(request.get).not.toHaveBeenCalled();
    permissions.codes.push(SecurityAction.JWT_KEY_READ);
    await flushPromises();
    expect(request.get).toHaveBeenCalledWith(
      root,
      undefined,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(ops.allowed(active, "rotate")).toBe(true);
    expect(ops.allowed(active, "revoke")).toBe(false);
    expect(ops.showAction(active, "revoke")).toBe(false);
    permissions.codes = [];
    await nextTick();
    expect(ops.inventory.value).toBeUndefined();
  });

  it.each([
    [active, "rotate", "确认轮换"],
    [active, "revoke", "确认吊销"],
    [historical, "revoke", "确认吊销"],
  ] as const)("直接执行核对原状态和确认文字 %s %s", async (key, action, confirmation) => {
    request.get.mockResolvedValue({ data: { ...inventory(false), mode: JwtKeyMode.Direct } });
    const ops = await setup();
    ops.open(key, action);
    await ops.submit("计划", "");
    await ops.submit("计划", confirmation === "确认轮换" ? "确认吊销" : "确认轮换");
    expect(request.post).not.toHaveBeenCalled();
    await ops.submit("计划", confirmation);
    expect(request.post).toHaveBeenCalledWith(
      root + "/" + action,
      {
        requestId: expect.any(String),
        kid: key.kid,
        reason: "计划",
        mode: "DIRECT",
        expectedStatus: key.status,
        confirmation,
      },
      expect.anything(),
    );
    expect(ops.operation.value?.status).toBe(JwtOperationStatus.Applied);
  });

  it("模式变化丢弃草稿，未知或矛盾的配置一律只读", async () => {
    const ops = await setup();
    ops.open(active, "rotate");
    request.get.mockResolvedValueOnce({ data: { ...inventory(false), mode: JwtKeyMode.Direct } });
    await ops.refresh();
    await nextTick();
    expect(ops.intent.value).toBeUndefined();
    expect(ops.allowed(active, "rotate")).toBe(true);
    for (const [managed, mode] of [
      [true, "DIRECT"],
      [false, "APPROVAL"],
      [true, "UNKNOWN"],
      [false, "READ_ONLY"],
    ] as const) {
      request.get.mockResolvedValueOnce({ data: { ...inventory(managed), mode } });
      await ops.refresh();
      expect(ops.mode.value).toBe(JwtKeyMode.ReadOnly);
      expect(ops.allowed(active, "rotate")).toBe(false);
    }
    expect(request.post).not.toHaveBeenCalled();
  });

  it("旧服务未受管时只读，清单失败不展示旧结果，刷新后可恢复", async () => {
    request.get.mockResolvedValueOnce({ data: inventory(false) });
    const ops = await setup();
    expect(ops.showAction(active, "rotate")).toBe(true);
    expect(ops.showAction(active, "revoke")).toBe(true);
    expect(ops.showAction(historical, "rotate")).toBe(false);
    expect(ops.showAction(standby, "revoke")).toBe(false);
    expect(ops.allowed(active, "rotate")).toBe(false);
    expect(ops.allowed(active, "revoke")).toBe(false);
    ops.open(active, "rotate");
    expect(ops.intent.value).toBeUndefined();
    ops.open(active, "revoke");
    expect(ops.intent.value).toBeUndefined();
    expect(request.post).not.toHaveBeenCalled();
    request.get.mockRejectedValueOnce(failure(503));
    await ops.refresh();
    expect(ops.failed.value).toBe(true);
    expect(ops.inventory.value).toBeUndefined();
    await ops.refresh();
    expect(ops.allowed(active, "rotate")).toBe(true);
  });

  it("校验版本状态、吊销确认和原因，历史版本仅允许单独吊销", async () => {
    const ops = await setup();
    expect(ops.allowed(standby, "rotate")).toBe(false);
    expect(ops.allowed(standby, "revoke")).toBe(false);
    expect(ops.allowed(historical, "rotate")).toBe(false);
    expect(ops.allowed({ ...active, kid: "stale" }, "revoke")).toBe(false);
    ops.open(historical, "revoke");
    for (const value of [" ", "a\nb", "a".repeat(201), "x\u007fy"])
      expect(validReason(value)).toBe(false);
    await ops.submit(" ", "确认吊销");
    await ops.submit("异常", "确认吊销 ");
    expect(request.post).not.toHaveBeenCalled();
    await ops.submit("  异常  ", "确认吊销");
    expect(request.post).toHaveBeenCalledWith(
      root + "/revoke",
      {
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        kid: "past",
        reason: "异常",
        confirmation: "确认吊销",
      },
      expect.objectContaining({ feedback: "silent" }),
    );
  });

  it("连续确认仅提交一次，签批轮换不发送确认字段，已登记仍待签批", async () => {
    const ops = await setup();
    ops.open(active, "rotate");
    await Promise.all([ops.submit("计划", ""), ops.submit("计划", "")]);
    expect(request.post).toHaveBeenCalledTimes(1);
    expect(request.post).toHaveBeenCalledWith(
      root + "/rotate",
      { requestId: expect.any(String), kid: active.kid, reason: "计划" },
      expect.anything(),
    );
    const row = ops.operation.value!;
    expect(row.status).toBe(JwtOperationStatus.Pending);
    request.get.mockResolvedValueOnce({ data: inventory(true, [row]) });
    await ops.refresh();
    expect(ops.pending(active, "rotate")).toBe(true);
    expect(ops.pending(active, "revoke")).toBe(false);
  });

  it("超时只按原 UUID 查询，404 保留工单号，再次查询不重发写入", async () => {
    const ops = await setup();
    ops.open(active, "revoke");
    request.post.mockRejectedValueOnce(new Error("timeout"));
    request.get.mockRejectedValueOnce(failure(404));
    await ops.submit("泄露", "确认吊销");
    const command = request.post.mock.calls[0]![1];
    const ticket = ops.uncertain.value[0]!;
    expect(ticket).toEqual({ requestId: command.requestId, kid: active.kid, action: "revoke" });
    expect(ops.lookupError.value).toContain("暂未找到");
    expect(request.get).toHaveBeenLastCalledWith(
      root + "/operations/" + command.requestId,
      undefined,
      expect.anything(),
    );
    ops.open(active, "revoke");
    expect(ops.intent.value).toBeUndefined();
    request.get.mockResolvedValueOnce({
      data: { ...operation(command), status: JwtOperationStatus.Applied },
    });
    await ops.lookup(ticket);
    expect(ops.operation.value?.status).toBe(JwtOperationStatus.Applied);
    expect(ops.uncertain.value).toHaveLength(0);
    expect(request.post).toHaveBeenCalledTimes(1);
  });

  it("轮换待核实时仍允许应急吊销，两项不明结果各自保留原编号", async () => {
    const ops = await setup();
    request.post.mockRejectedValue(new Error("timeout"));
    request.get.mockRejectedValue(failure(503));
    ops.open(active, "rotate");
    await ops.submit("轮换", "");
    ops.open(active, "revoke");
    await ops.submit("应急", "确认吊销");
    expect(ops.uncertain.value.map((ticket) => ticket.requestId)).toEqual(
      request.post.mock.calls.map(([, command]) => command.requestId),
    );
    expect(ops.pending(active, "rotate")).toBe(true);
    expect(ops.pending(active, "revoke")).toBe(true);
    expect(request.post).toHaveBeenCalledTimes(2);
  });

  it("派发前丢失写权限不提交也不查询未发送的工单", async () => {
    const ops = await setup();
    ops.open(active, "rotate");
    const response = ops.submit("换钥", "");
    permissions.codes = [SecurityAction.JWT_KEY_READ];
    await response;
    expect(request.post).not.toHaveBeenCalled();
    expect(ops.uncertain.value).toHaveLength(0);
    expect(request.get.mock.calls.every(([path]) => path === root)).toBe(true);
  });

  it("实际发送之前切换身份会取消原写入", async () => {
    const ops = await setup();
    ops.open(active, "rotate");
    const response = ops.submit("计划", "");
    permissions.contextEpoch++;
    await response;
    expect(request.post).not.toHaveBeenCalled();
    expect(ops.uncertain.value).toHaveLength(0);
  });

  it("明确冲突不重放或查询未登记工单，拒绝时同步权限", async () => {
    const ops = await setup();
    for (const status of [409, 403]) {
      ops.open(active, "rotate");
      request.post.mockRejectedValueOnce(failure(status));
      await ops.submit("计划", "");
      await flushPromises();
      expect(ops.uncertain.value).toHaveLength(0);
      expect(ops.notice.value).toContain(status === 409 ? "已变化" : "无权");
    }
    expect(refreshPermissions).toHaveBeenCalledTimes(1);
    expect(request.get.mock.calls.every(([path]) => path === root)).toBe(true);
  });

  it("撤回写权限丢弃草稿，换身份后丢弃旧申请的迟到结果", async () => {
    const ops = await setup();
    ops.open(active, "rotate");
    permissions.codes = [SecurityAction.JWT_KEY_READ, SecurityAction.JWT_KEY_REVOKE];
    await nextTick();
    expect(ops.intent.value).toBeUndefined();
    ops.open(active, "revoke");
    let resolve!: () => void;
    request.post.mockImplementationOnce(
      (_path, command) =>
        new Promise((done) => {
          resolve = () => done({ data: operation(command) });
        }),
    );
    const pending = ops.submit("异常", "确认吊销");
    await flushPromises();
    permissions.contextEpoch++;
    permissions.memberId = "2";
    resolve();
    await pending;
    await flushPromises();
    expect(ops.operation.value).toBeUndefined();
    expect(ops.saving.value).toBe(false);
    expect(ops.intent.value).toBeUndefined();
    expect(ops.inventory.value?.keys).toHaveLength(3);
  });
});
