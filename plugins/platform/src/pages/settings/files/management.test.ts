import { ApiError } from "@ingot/admin-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import {
  allows,
  clean,
  fileDraft,
  permission,
  policyDraft,
  useFileMutation,
  useFileQuery,
} from "./useOps";
import {
  FilePageAPI,
  FileActionAPI,
  ManagedContentAPI,
  FileSettingsAPI,
  SavePolicyAPI,
} from "@/api/settings/files";
import type { ManagedFile, PolicyDetail, PolicyFields } from "@/models/files";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  binary: vi.fn(),
  status: vi.fn(),
}));
const unavailable = ref(false),
  contextEpoch = ref(1),
  version = ref("v1");
vi.mock("@ingot/admin-core", async (original) => {
  const actual = await original<typeof import("@ingot/admin-core")>();
  return {
    ...actual,
    request: api,
    requestFileBinary: api.binary,
    FileOperationAPI: api.status,
    fileReceiptScope: () => "platform:" + contextEpoch.value,
    Message: { success: vi.fn(), warning: vi.fn() },
    useCapabilities: () => ({ unavailable, contextEpoch, version }),
  };
});
const row: ManagedFile = {
  fileId: "f",
  policyId: "MEMBER_AVATAR",
  version: "9",
  policyVersion: "3",
  contentType: "image/jpeg",
  size: 100,
  purpose: "MEMBER_AVATAR",
  storageId: "default",
  status: "ACTIVE",
  createdAt: "2026-12-01T00:00:00Z",
  effectiveAccess: "PRIVATE",
  overrides: { access: "PRIVATE" },
  restrictionReasons: [],
  operations: [permission("read"), permission("preview")],
};
function harness(setup: () => () => ReturnType<typeof h>) {
  return mount(defineComponent({ setup }), {
    global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]] },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  api.status.mockReset();
  sessionStorage.clear();
  unavailable.value = false;
  contextEpoch.value = 1;
  version.value = "v1";
});
describe("平台文件治理", () => {
  it("按文件与每个引用的允许操作求交，不从文件读取权推断引用权", () => {
    const preview = (operations: string[]) =>
      allows(row, "preview") && allows({ operations }, "preview");
    expect(preview([permission("download")])).toBe(false);
    expect(preview([permission("preview")])).toBe(true);
    expect(allows(row, "references")).toBe(false);
    expect(allows(undefined, "read")).toBe(false);
  });
  it("筛选、继承、切模板分别处理空值和两个策略版本，不能发布", () => {
    expect(clean({ keyword: "", tenantId: undefined, page: 1 })).toEqual({ page: 1 });
    const patch = fileDraft(row, {}, "清空", { id: "MEMBER_AVATAR_STRICT", version: "6" });
    expect(patch).toEqual({
      expectedVersion: "9",
      expectedPolicyVersion: "3",
      access: null,
      policyId: "MEMBER_AVATAR_STRICT",
      targetPolicyVersion: "6",
      reason: "清空",
    });
    FileSettingsAPI("f", patch, "op");
    expect(api.patch).toHaveBeenCalledWith("/api/file/v1/platform/files/f", patch, {
      headers: { "Idempotency-Key": "op" },
    });
    FileActionAPI(
      "f",
      { action: "UNPUBLISH", expectedVersion: "10", expectedPolicyVersion: "6", reason: "撤下" },
      "op2",
    );
    expect(api.post).toHaveBeenCalledWith(
      "/api/file/v1/platform/files/f/actions",
      expect.objectContaining({ action: "UNPUBLISH" }),
      { headers: { "Idempotency-Key": "op2" } },
    );
  });
  it("确认策略只能提交对应草稿，集合整体替换和保留期显式清空", () => {
    const fields: PolicyFields = {
      name: "策略",
      access: "PRIVATE",
      allowShare: false,
      allowedTypes: ["image/jpeg"],
      sizes: ["SMALL", "MEDIUM"],
      maxBytes: 1000,
      uploadTtlSeconds: 20,
      shareMaxSeconds: 0,
      orphanDays: 7,
      trashDays: 7,
      retentionDays: 30,
    };
    const old: PolicyDetail = {
      ...fields,
      id: "avatar",
      purpose: "MEMBER_AVATAR",
      version: "1",
      operations: [],
      limits: {
        accessModes: ["PRIVATE"],
        canShare: false,
        maxBytes: 2000,
        allowedTypes: ["image/jpeg"],
        maxUploadTtlSeconds: 60,
        maxShareSeconds: 0,
        sizes: ["SMALL", "MEDIUM"],
      },
    };
    const draft = policyDraft(old, { ...fields, sizes: ["MEDIUM"], retentionDays: null });
    expect(draft).toEqual({ expectedVersion: "1", sizes: ["MEDIUM"], retentionDays: null });
    SavePolicyAPI(old.id, { ...draft, previewId: "preview", reason: "调整" }, "op");
    expect(api.patch).toHaveBeenCalledWith(
      "/api/file/v1/platform/policies/avatar",
      expect.objectContaining({ previewId: "preview" }),
      expect.anything(),
    );
  });
  it("回收站走独立路径，下载不附加规格，不接受路径拼接", () => {
    const signal = new AbortController().signal;
    FilePageAPI({ page: 2 }, true, signal);
    expect(api.get).toHaveBeenCalledWith(
      "/api/file/v1/platform/trash",
      { page: 2 },
      expect.objectContaining({ signal }),
    );
    ManagedContentAPI("f", "ref1", "preview", signal, "SMALL");
    ManagedContentAPI("f", "ref2", "download", signal, "SMALL");
    expect(api.binary.mock.calls.map((c) => c[0])).toEqual([
      "/api/file/v1/platform/files/f/preview?refId=ref1&size=SMALL",
      "/api/file/v1/platform/files/f/download?refId=ref2",
    ]);
    expect(() => ManagedContentAPI("f", "../ref", "preview", signal)).toThrow();
  });
  it("只加载激活页签，切换身份时取消请求，拒绝迟到结果", async () => {
    const active = ref(false);
    let resolve!: (value: { data: string }) => void;
    const late = {
      promise: new Promise<{ data: string }>((r) => {
        resolve = r;
      }),
    };
    api.get.mockReturnValueOnce(late.promise).mockResolvedValue({ data: "新身份" });
    const wrapper = harness(() => {
      const q = useFileQuery<string>(
        "references",
        () => ({ id: "1" }),
        () => active.value,
        api.get,
      );
      return () => h("span", q.data.value || "");
    });
    await flushPromises();
    expect(api.get).not.toHaveBeenCalled();
    active.value = true;
    await flushPromises();
    const signal = api.get.mock.calls[0]![1] as AbortSignal;
    contextEpoch.value++;
    await flushPromises();
    expect(signal.aborted).toBe(true);
    resolve({ data: "旧身份" });
    await flushPromises();
    expect(wrapper.text()).toBe("新身份");
    unavailable.value = true;
    await flushPromises();
    expect(wrapper.text()).toBe("");
    wrapper.unmount();
  });
  it("返回窗口时重新校验，权限版本不变也要清除被拒绝的缓存", async () => {
    api.get.mockResolvedValueOnce({ data: "当前文件" }).mockRejectedValueOnce(new Error("失权"));
    const wrapper = harness(() => {
      const q = useFileQuery<string>(
        "detail",
        () => ({ id: "f" }),
        () => true,
        api.get,
      );
      return () => h("span", q.data.value ?? "");
    });
    await flushPromises();
    expect(wrapper.text()).toBe("当前文件");
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    await flushPromises();
    expect(wrapper.text()).toBe("");
    expect(api.get).toHaveBeenCalledTimes(2);
    wrapper.unmount();
    window.dispatchEvent(new Event("focus"));
    expect(api.get).toHaveBeenCalledTimes(2);
  });
  it.each(["focus", "availability"])(
    "权限版本不变时，%s 之后拒绝旧查询的迟到成功",
    async (event) => {
      let finish!: (value: { data: string }) => void;
      api.get
        .mockReset()
        .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
        .mockRejectedValueOnce(new ApiError({ kind: "http", status: 403, message: "已撤权" }));
      const wrapper = harness(() => {
        const q = useFileQuery<string>(
          "detail",
          () => ({ id: "f" }),
          () => true,
          api.get,
        );
        return () => h("span", q.data.value ?? q.error.value);
      });
      await flushPromises();
      const first = api.get.mock.calls[0]![1] as AbortSignal;
      if (event === "focus") {
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("focus"));
      } else {
        unavailable.value = true;
        await flushPromises();
        unavailable.value = false;
      }
      await flushPromises();
      finish({ data: "旧授权下的文件" });
      await flushPromises();
      expect(wrapper.text()).not.toContain("旧授权");
      expect(first.aborted).toBe(true);
      expect(api.get).toHaveBeenCalledTimes(2);
      expect(wrapper.text()).toContain("没有权限");
      wrapper.unmount();
    },
  );
  it("作业查单区分临时故障和失权，撤权后手动重试也不能绕过页面禁用", async () => {
    const enabled = ref(true);
    let retry!: () => unknown;
    api.get
      .mockRejectedValueOnce(new ApiError({ kind: "http", status: 503, message: "临时故障" }))
      .mockResolvedValueOnce({ data: "已恢复" })
      .mockRejectedValueOnce(new ApiError({ kind: "http", status: 403, message: "已撤权" }));
    const wrapper = harness(() => {
      const query = useFileQuery<string>(
        "job",
        () => ({ id: "j" }),
        () => enabled.value,
        api.get,
      );
      retry = query.retry;
      return () => h("span", query.error.value || query.data.value);
    });
    await flushPromises();
    expect(wrapper.text()).toContain("暂时无法获取");
    await retry();
    expect(wrapper.text()).toBe("已恢复");
    await retry();
    expect(wrapper.text()).toContain("没有权限");
    enabled.value = false;
    await retry();
    expect(api.get).toHaveBeenCalledTimes(3);
    wrapper.unmount();
  });
  it("分享提交只刷新分享和审计，保留创建窗口依赖的详情、引用与策略", async () => {
    const views = ["shares", "own-share", "audit", "detail", "references", "share-limit"];
    const loads = views.map(() => vi.fn().mockResolvedValue({ data: "ok" }));
    let mutation!: ReturnType<typeof useFileMutation>;
    const wrapper = harness(() => {
      views.forEach((view, i) =>
        useFileQuery(
          view,
          () => ({}),
          () => true,
          loads[i]!,
        ),
      );
      mutation = useFileMutation(undefined, "share");
      return () => h("span");
    });
    await flushPromises();
    await mutation.run(vi.fn().mockResolvedValue({ data: "已提交" }));
    expect(loads.map((load) => load.mock.calls.length)).toEqual([2, 2, 2, 1, 1, 1]);
    wrapper.unmount();
  });
  it("提交成功触发弹窗卸载时不残留待核对操作号", async () => {
    let mutation!: ReturnType<typeof useFileMutation>;
    const wrapper = harness(() => {
      mutation = useFileMutation(() => wrapper.unmount());
      return () => h("span");
    });
    await mutation.run(vi.fn().mockResolvedValue({ data: "已提交" }));
    const reopened = harness(() => {
      mutation = useFileMutation();
      return () => h("span");
    });
    expect(mutation.history.value).toEqual([]);
    reopened.unmount();
  });
  it("写入已确认后刷新失败不改变原操作终态", async () => {
    const refresh = vi
      .spyOn(QueryClient.prototype, "invalidateQueries")
      .mockRejectedValueOnce(new Error("刷新失败"));
    let mutation!: ReturnType<typeof useFileMutation>;
    const wrapper = harness(() => {
      mutation = useFileMutation();
      return () => h("span");
    });
    try {
      const send = vi.fn().mockResolvedValue({ data: "已提交" });
      expect(await mutation.run(send)).toBe("已提交");
      expect(mutation.pending.value).toBe("");
      expect(mutation.history.value).toEqual([]);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
      refresh.mockRestore();
    }
  });
  it("批量提交丢失回包后，重开页面只向原身份提供逐项回执", async () => {
    let mutation!: ReturnType<typeof useFileMutation>;
    const open = () =>
      harness(() => {
        mutation = useFileMutation();
        return () => h("span");
      });
    const first = open();
    const send = vi.fn().mockRejectedValue(new Error("timeout"));
    await mutation.run(send);
    const requestId = send.mock.calls[0]![0];
    first.unmount();
    const other = open();
    contextEpoch.value++;
    expect(mutation.history.value).not.toContain(requestId);
    await mutation.lookup(requestId);
    expect(api.status).not.toHaveBeenCalled();
    contextEpoch.value--;
    expect(mutation.history.value).toContain(requestId);
    const items = [
      { fileId: "a", ok: true },
      { fileId: "b", ok: false, code: "RevisionConflict" },
    ];
    api.status.mockResolvedValue({ data: { state: "COMMITTED", requestId, result: { items } } });
    expect(await mutation.lookup(requestId)).toMatchObject({ items });
    expect(mutation.history.value).not.toContain(requestId);
    expect(send).toHaveBeenCalledTimes(1);
    other.unmount();
  });
  it("权限版本切换后原操作号可重新查单，迟到的旧回包不得清除新查询或提交页面", async () => {
    let mutation!: ReturnType<typeof useFileMutation>;
    const committed = vi.fn();
    const wrapper = harness(() => {
      mutation = useFileMutation(committed);
      return () => h("span");
    });
    const send = vi.fn().mockRejectedValue(new Error("timeout"));
    await mutation.run(send);
    const requestId = mutation.pending.value;
    let resolve!: (value: unknown) => void;
    api.status
      .mockReturnValueOnce(
        new Promise((r) => {
          resolve = r;
        }),
      )
      .mockResolvedValueOnce({ data: { requestId, state: "PENDING" } })
      .mockResolvedValueOnce({ data: { requestId, state: "FAILED" } });
    const stale = mutation.reconcile();
    version.value = "v2";
    await mutation.lookup(requestId);
    resolve({ data: { requestId, state: "COMMITTED", result: { jobId: "old" } } });
    expect(await stale).toBeUndefined();
    expect(committed).not.toHaveBeenCalled();
    expect(mutation.pending.value).toBe(requestId);
    expect(mutation.history.value).toContain(requestId);
    await mutation.reconcile();
    expect(mutation.pending.value).toBe("");
    expect(mutation.history.value).toEqual([]);
    expect(send).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it("未知查单状态、错号和服务异常保留原单，恢复后只查不重发", async () => {
    let mutation!: ReturnType<typeof useFileMutation>;
    const wrapper = harness(() => {
      mutation = useFileMutation();
      return () => h("span");
    });
    const send = vi
      .fn()
      .mockRejectedValue(new ApiError({ kind: "http", status: 503, message: "超时" }));
    await mutation.run(send);
    const requestId = mutation.pending.value;
    api.status
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValueOnce({ data: { requestId: "other", state: "FAILED" } })
      .mockResolvedValueOnce({ data: { requestId, state: "UNKNOWN" } })
      .mockResolvedValueOnce({ data: { requestId, state: "COMMITTED" } });
    for (let i = 0; i < 3; i++) {
      await mutation.reconcile();
      await mutation.run(send);
      expect(mutation.pending.value).toBe(requestId);
      expect(mutation.history.value).toContain(requestId);
    }
    expect(await mutation.reconcile()).toBeDefined();
    expect(mutation.history.value).toEqual([]);
    expect(send).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it("治理写入明确取消只清除本次回执，允许重新操作", async () => {
    let mutation!: ReturnType<typeof useFileMutation>;
    const wrapper = harness(() => {
      mutation = useFileMutation();
      return () => h("span");
    });
    const send = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({ kind: "cancelled", code: "FileWriteDeclined", message: "取消" }),
      )
      .mockResolvedValueOnce({ data: "ok" });
    await mutation.run(send);
    expect(mutation.pending.value).toBe("");
    expect(mutation.history.value).not.toContain(send.mock.calls[0][0]);
    expect(await mutation.run(send)).toBe("ok");
    expect(api.status).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it("写入超时只查原单，不能产生第二次写入", async () => {
    let mutation!: ReturnType<typeof useFileMutation>;
    const wrapper = harness(() => {
      mutation = useFileMutation();
      return () => h("span");
    });
    const send = vi.fn().mockRejectedValue(new Error("timeout"));
    await mutation.run(send);
    await mutation.run(send);
    expect(send).toHaveBeenCalledTimes(1);
    const requestId = send.mock.calls[0]![0];
    api.status.mockResolvedValue({
      data: { state: "COMMITTED", requestId, result: { jobId: "job" } },
    });
    expect(await mutation.reconcile()).toEqual({ jobId: "job" });
    expect(api.status).toHaveBeenCalledWith(requestId);
    expect(mutation.pending.value).toBe("");
    wrapper.unmount();
  });
});
