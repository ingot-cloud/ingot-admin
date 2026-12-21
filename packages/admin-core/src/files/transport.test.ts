// @vitest-environment node
import { ApiError } from "@ingot/http-client";
import { beforeEach, expect, it, vi } from "vitest";
import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { BLOB_LIMIT, binary, readBounded } from "./transport";
import { FileFormSave, ImageUpload, type FileUpload } from "@/api/common/files";

const state = vi.hoisted(() => ({
  epoch: 1,
  get: vi.fn(),
  delete: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  rawRequest: vi.fn(),
}));
vi.mock("@/stores/modules/auth", () => ({
  usePermissions: () => ({ contextEpoch: state.epoch }),
  useAuthStore: () => ({}),
}));
vi.mock("@ingot/auth-core", () => ({ currentSessionContext: () => "context" }));
vi.mock("@/net", () => ({ request: state }));
const stream = () => new Blob(["abc"]).stream();
beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  state.rawRequest.mockImplementation(async (c) => (await c.adapter(c)).data);
});
it("限制未知长度、提前结束和旧身份，流式写入不再拼接第二份 Blob", async () => {
  for (const length of [4, BLOB_LIMIT + 1])
    await expect(readBounded(stream(), BLOB_LIMIT, length, vi.fn())).rejects.toThrow();
  await expect(readBounded(stream(), 2, undefined, vi.fn())).rejects.toThrow();
  const target = { write: vi.fn(), close: vi.fn(), abort: vi.fn() };
  const blob = await readBounded(stream(), 3, 3, vi.fn(), target);
  expect(blob.size).toBe(0);
  expect(target.close).toHaveBeenCalledOnce();
  vi.spyOn(axios, "getAdapter").mockReturnValue(async (config) => {
    state.epoch++;
    return {
      data: stream(),
      headers: { "content-type": "image/png" },
      status: 200,
      statusText: "OK",
      config,
    };
  });
  await expect(binary("/file", { target })).rejects.toThrow();
  expect(target.abort).toHaveBeenCalledOnce();
});
it.each([401, 403, 409, 413, 429, 503])(
  "保留 %i 的错误码、状态和 Retry-After，不重试",
  async (status) => {
    vi.spyOn(axios, "getAdapter").mockReturnValue(async (config: InternalAxiosRequestConfig) => {
      const res: AxiosResponse = {
        config,
        headers: new AxiosHeaders({ "Retry-After": "2" }),
        status,
        statusText: "",
        data: new Response(JSON.stringify({ code: "failed" })).body,
      };
      throw new AxiosError("failed", "ERR_BAD_REQUEST", config, undefined, res);
    });
    await expect(binary("/file")).rejects.toMatchObject({
      response: { status, data: { code: "failed" }, headers: { "Retry-After": "2" } },
    });
    expect(state.rawRequest).toHaveBeenCalledOnce();
  },
);
it("二进制响应兼容 S0200，不附加加密，空正文失败仍有 HTTP 状态", async () => {
  vi.spyOn(axios, "getAdapter").mockReturnValue(async (config) => ({
    config,
    statusText: "",
    status: 200,
    headers: { "content-type": "image/png" },
    data: stream(),
  }));
  const res = await binary("/file");
  expect(res.code).toBe("S0200");
  expect(res.data.size).toBe(3);
  expect(state.rawRequest.mock.calls[0]?.[0].crypto).toBeUndefined();
  vi.spyOn(axios, "getAdapter").mockReturnValue(async (config) => {
    throw new AxiosError("failed", "ERR_BAD_REQUEST", config, undefined, {
      config,
      statusText: "",
      status: 403,
      headers: {},
      data: null,
    });
  });
  await expect(binary("/file")).rejects.toMatchObject({ response: { status: 403 } });
});
const ready = {
  uploadId: "id",
  purpose: "tenant-member-avatar-update",
  mode: "SINGLE",
  state: "READY",
  expiresAt: "2099-01-01T00:00:00Z",
  maxBytes: 50,
  receivedBytes: 3,
} satisfies FileUpload;
it("独立表单分别上传，重复提交共用一次业务写，超时后保持原单", async () => {
  const image = new File(["abc"], "a.png", { type: "image/png" });
  state.post
    .mockResolvedValueOnce({ data: { ...ready, state: "CREATED" } })
    .mockResolvedValueOnce({ data: ready });
  state.put.mockImplementation(async (_url, file, c) => ({
    data: {
      uploadId: "id",
      size: file.size,
      sha256: c.headers["In-File-Sha256"],
      state: "RECEIVED",
    },
  }));
  const form = new ImageUpload();
  const upload = form.start(image, ready.purpose, "1");
  expect(form.start(image, ready.purpose, "1")).toBe(upload);
  expect(() => form.start(image, ready.purpose, "2")).toThrow();
  const save = new FileFormSave();
  const send = vi.fn().mockRejectedValue(new Error("timeout"));
  const first = save.submit(upload, send);
  expect(save.submit(upload, send)).toBe(first);
  await expect(first).rejects.toThrow("timeout");
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith("id", save.requestId);
  expect(state.put).toHaveBeenCalledOnce();
  expect(form.createId).not.toBe(new ImageUpload().createId);
});
it("已消费、校验失败和过期凭证不提交", async () => {
  const save = vi.fn();
  for (const item of [
    { ...ready, state: "BOUND" },
    { ...ready, state: "FAILED" },
    { ...ready, expiresAt: "invalid" },
  ])
    await expect(
      new FileFormSave().submit(Promise.resolve(item as FileUpload), save),
    ).rejects.toThrow();
  expect(save).not.toHaveBeenCalled();
});

it.each([
  [200, undefined, "bytes=0-2", false],
  [206, "bytes 1-3/6", "bytes=0-2", false],
  [206, "bytes 0-3/6", "bytes=0-3", false],
  [206, "bytes 0-2/6", "bytes=0-2", true],
  [206, "bytes 3-5/6", "bytes=-3", true],
  [206, "bytes 3-5/6", "bytes=3-", true],
] as const)("校验区间 %i %s %s", async (status, actual, range, valid) => {
  vi.spyOn(axios, "getAdapter").mockReturnValue(async (config) => ({
    config,
    status,
    statusText: "",
    data: stream(),
    headers: { "content-type": "image/png", "content-range": actual, "content-length": "3" },
  }));
  const target = { write: vi.fn(), close: vi.fn(), abort: vi.fn() };
  const download = binary("/file", { target, range });
  if (valid) {
    await download;
    expect(target.close).toHaveBeenCalledOnce();
  } else {
    await expect(download).rejects.toThrow();
    expect(target.write).not.toHaveBeenCalled();
    expect(target.abort).toHaveBeenCalledOnce();
  }
});

it("明确限流后原单续传，二次网络异常不得继续重放", async () => {
  const form = new ImageUpload();
  const created = { ...ready, state: "CREATED", receivedBytes: 0 };
  const file = new File(["abc"], "a.png", { type: "image/png" });
  state.post.mockResolvedValueOnce({ data: created });
  state.get.mockResolvedValue({ data: created });
  state.put
    .mockRejectedValueOnce(
      new ApiError({ kind: "http", status: 429, code: "FileThrottled", message: "busy" }),
    )
    .mockRejectedValueOnce(new Error("timeout"));
  await expect(form.start(file, ready.purpose, "1")).rejects.toThrow("busy");
  await expect(form.resume()).rejects.toThrow("繁忙");
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2500);
  await expect(form.resume()).rejects.toThrow("timeout");
  await expect(form.resume()).rejects.toThrow("不可续办");
  expect(state.post).toHaveBeenCalledOnce();
  expect(state.put).toHaveBeenCalledTimes(2);
  expect(state.put.mock.calls[1].slice(0, 2)).toEqual(state.put.mock.calls[0].slice(0, 2));
});

it.each(["create", "put", "complete"])("丢失 %s 响应时原单核对，只执行剩余步骤", async (stage) => {
  const form = new ImageUpload();
  const created = { ...ready, state: "CREATED", receivedBytes: 0 };
  const received = { ...ready, state: "RECEIVED" };
  const file = new File(["abc"], "a.png", { type: "image/png" });
  state.post.mockImplementation(async (url) => {
    if (url.endsWith("/complete") ? stage === "complete" : stage === "create")
      throw Error("timeout");
    return { data: url.endsWith("/complete") ? ready : created };
  });
  state.put.mockImplementation(async (_url, _file, c) => {
    if (stage === "put") throw Error("timeout");
    return {
      data: { uploadId: "id", state: "RECEIVED", size: 3, sha256: c.headers["In-File-Sha256"] },
    };
  });
  state.get.mockImplementation(async (url) => ({
    data: url.includes("/operations/")
      ? {
          requestId: stage === "create" ? form.createId : form.completeId,
          state: "COMMITTED",
          result: { uploadId: "id" },
        }
      : stage === "create"
        ? created
        : stage === "put"
          ? received
          : ready,
  }));
  await expect(form.start(file, ready.purpose, "1")).rejects.toThrow("timeout");
  const recover = form.resume();
  expect(form.resume()).toBe(recover);
  expect(await recover).toMatchObject(ready);
  expect(state.post).toHaveBeenCalledTimes(2);
  expect(state.put).toHaveBeenCalledOnce();
  if (stage === "put") expect(state.get).toHaveBeenCalledOnce();
});
it("业务结果未知向来源查单，身份变更后不重放", async () => {
  const form = new FileFormSave();
  const submit = vi.fn().mockRejectedValue(new Error("timeout"));
  await expect(form.submit(Promise.resolve(ready), submit)).rejects.toThrow();
  state.get.mockResolvedValue({ data: { requestId: form.requestId, state: "PENDING" } });
  expect((await form.reconcile("iam")).state).toBe("PENDING");
  expect(state.get.mock.calls[0]?.[0]).toBe("/api/iam/v1/file-operations/" + form.requestId);
  state.epoch++;
  await expect(form.reconcile("iam")).rejects.toThrow();
  expect(state.get).toHaveBeenCalledOnce();
  expect(submit).toHaveBeenCalledOnce();
});

it("查单恢复的凭证不能在新身份下发起业务提交", async () => {
  const form = new ImageUpload();
  const file = new File(["abc"], "a.png", { type: "image/png" });
  state.post.mockRejectedValueOnce(new Error("timeout"));
  await expect(form.start(file, ready.purpose, "1")).rejects.toThrow();
  state.get
    .mockResolvedValueOnce({
      data: { requestId: form.createId, state: "COMMITTED", result: { uploadId: "id" } },
    })
    .mockResolvedValueOnce({ data: { ...ready } });
  const upload = await form.reconcile();
  state.epoch++;
  const submit = vi.fn();
  await expect(new FileFormSave().submit(Promise.resolve(upload), submit)).rejects.toThrow(
    "上传身份已改变",
  );
  expect(submit).not.toHaveBeenCalled();
});

it("平台独立上传按策略创建，只接受绑定到文件的完成结果", async () => {
  const file = new File(["abc"], "文档.pdf", { type: "application/pdf" });
  const purpose = "platform-file-upload";
  const created = { ...ready, purpose, state: "CREATED" };
  const ok = { ...ready, purpose, state: "BOUND", fileId: "file-1" };
  state.put.mockImplementation(async (_url, file, config) => ({
    data: {
      uploadId: "id",
      size: file.size,
      sha256: config.headers["In-File-Sha256"],
      state: "RECEIVED",
    },
  }));
  for (const invalid of [
    { ...ready, purpose },
    { ...ok, fileId: undefined },
  ]) {
    state.post.mockResolvedValueOnce({ data: created }).mockResolvedValueOnce({ data: invalid });
    await expect(new ImageUpload("PUBLIC_RESOURCE").start(file, purpose)).rejects.toThrow();
  }
  state.post.mockResolvedValueOnce({ data: created }).mockResolvedValueOnce({ data: ok });
  await expect(new ImageUpload("PUBLIC_RESOURCE").start(file, purpose)).resolves.toEqual(ok);
  expect(state.post).toHaveBeenCalledWith(
    "/api/file/v1/uploads",
    expect.objectContaining({ policyId: "PUBLIC_RESOURCE", purpose }),
    expect.anything(),
  );
  await expect(new ImageUpload().start(file, ready.purpose, "1")).rejects.toThrow();
});

it("412 等待用户时已归还名额，重发时重新排队并使用原批次信号", async () => {
  const controller = new AbortController();
  let active = 0;
  let attempts = 0;
  vi.spyOn(axios, "getAdapter").mockReturnValue(async (config) => {
    expect(active).toBe(1);
    expect(config.signal).toBe(controller.signal);
    const response = {
      config,
      statusText: "",
      headers: { "content-type": "multipart/form-data; boundary=file" },
    };
    if (++attempts === 1) {
      throw new AxiosError("challenge", "ERR_BAD_REQUEST", config, undefined, {
        ...response,
        status: 412,
        data: new Response(JSON.stringify({ code: "CHALLENGE_REQUIRED" })).body,
      });
    }
    return { ...response, status: 200, data: stream() };
  });
  state.rawRequest.mockImplementationOnce(async (config) => {
    await expect(config.adapter(config)).rejects.toMatchObject({ response: { status: 412 } });
    expect(active).toBe(0);
    return (await config.adapter({ ...config, __challengeRetryCount: 1 })).data;
  });
  await binary("/api/file/v1/thumbnails/batch", {
    data: { refIds: ["a"], size: "SMALL" },
    signal: controller.signal,
    dispatch: async (send) => {
      active++;
      try {
        return await send(new AbortController().signal);
      } finally {
        active--;
      }
    },
  });
  expect(attempts).toBe(2);
  expect(active).toBe(0);
});

const paused = new ApiError({ kind: "cancelled", code: "FileWriteDeclined", message: "取消" });
const originalImage = new File(["abc"], "a.png", { type: "image/png" });
const originalStatus = {
  ...ready,
  state: "CREATED",
  receivedBytes: 0,
  declaredBytes: 3,
  declaredSha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
};
const receipt = {
  data: { uploadId: "id", size: 3, sha256: originalStatus.declaredSha256, state: "RECEIVED" },
};

it.each(["put", "complete"])("明确拒绝 %s 后只查原上传，核对声明后人工续办", async (step) => {
  const form = new ImageUpload();
  state.post.mockResolvedValueOnce({ data: originalStatus });
  if (step === "put") state.put.mockRejectedValueOnce(paused);
  else state.post.mockRejectedValueOnce(paused);
  state.put.mockResolvedValueOnce(receipt);
  state.post.mockResolvedValueOnce({ data: ready });
  const status =
    step === "put" ? originalStatus : { ...originalStatus, state: "RECEIVED", receivedBytes: 3 };
  state.get
    .mockResolvedValueOnce({ data: { ...status, declaredSha256: "changed" } })
    .mockResolvedValueOnce({ data: { ...status, expiresAt: "2000-01-01T00:00:00Z" } })
    .mockResolvedValueOnce({ data: { ...status, receivedBytes: 1 } })
    .mockResolvedValueOnce({ data: status });
  await expect(form.start(originalImage, ready.purpose)).rejects.toBe(paused);
  expect(form.paused).toBe(true);
  await expect(form.resume()).rejects.toThrow("声明");
  await expect(form.resume()).rejects.toThrow("有效期");
  await expect(form.resume()).rejects.toThrow("状态");
  expect(await form.resume()).toEqual(ready);
  expect(form.paused).toBe(false);
  expect(state.get.mock.calls.every(([path]) => path.endsWith("/uploads/id"))).toBe(true);
  expect(state.put).toHaveBeenCalledTimes(step === "put" ? 2 : 1);
  expect(state.post).toHaveBeenCalledTimes(step === "put" ? 2 : 3);
  for (const [, , config] of state.post.mock.calls.slice(1))
    expect(config.headers["Idempotency-Key"]).toBe(form.completeId);
});

it("取消原单本身被拒绝后保留原步骤，续办遇到网络未知不能再次发送", async () => {
  const form = new ImageUpload();
  state.post.mockResolvedValueOnce({ data: originalStatus });
  state.put.mockRejectedValueOnce(paused).mockRejectedValueOnce(Error("timeout"));
  state.delete.mockRejectedValueOnce(paused);
  state.get.mockResolvedValue({ data: originalStatus });
  await expect(form.start(originalImage, ready.purpose)).rejects.toBe(paused);
  await expect(form.cancel()).rejects.toBe(paused);
  await expect(form.resume()).rejects.toThrow("timeout");
  await expect(form.resume()).rejects.toThrow("不可续办");
  expect(state.put).toHaveBeenCalledTimes(2);
});
