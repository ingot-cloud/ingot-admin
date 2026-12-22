// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { ApiError } from "@ingot/http-client";
import {
  MultipartUpload,
  fileHashes,
  verifiedParts,
  type MultipartSession,
  type PendingUpload,
} from "./multipart";

const mock = vi.hoisted(() => ({
  identity: "a",
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  operation: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/net", () => ({ request: mock }));
vi.mock("@/api/common/files", () => ({
  CancelUploadAPI: mock.cancel,
  FileOperationAPI: mock.operation,
}));
vi.mock("./transport", () => ({
  FILE_PREFIX: "/api/file/v1",
  segment: (id: string) => id,
  sessionKey: () => mock.identity,
  guard: (id: string, signal?: AbortSignal) => {
    if (id !== mock.identity || signal?.aborted) throw new Error("已取消");
  },
}));
const offline = new ApiError({ kind: "network", message: "offline" });
const step = 8 * 1024 * 1024;
const policy = "BUSINESS_ATTACHMENT";
async function fixture(size = 10) {
  const buffer = new Uint8Array(size);
  buffer[0] = 1;
  const file = new File([buffer], "a.pdf", { type: "application/pdf" });
  const digests = await fileHashes(file, () => {});
  expect(digests.sha256).toBe(createHash("sha256").update(buffer).digest("hex"));
  const pending: PendingUpload = {
    uploadId: "u",
    filename: file.name,
    contentType: file.type,
    policyId: policy,
    purpose: "platform-file-upload",
    sha256: digests.sha256,
    size,
    receivedBytes: 0,
    state: "CREATED",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  };
  const row: MultipartSession = { ...pending, mode: "MULTIPART", parts: [], partSize: step };
  mock.get.mockImplementation(async () => ({ data: row }));
  return { file, pending, row, parts: digests.parts };
}
beforeEach(() => {
  vi.resetAllMocks();
  mock.identity = "a";
});
it("重选原文件后只传缺片，双片并发，complete 响应丢失仅按原键查单", async () => {
  const { file, pending, row, parts } = await fixture(step * 2 + 3);
  row.parts.push(parts[0]);
  row.receivedBytes = step;
  let inflight = 0,
    peak = 0;
  mock.put.mockImplementation(async (url: string, blob: Blob) => {
    const part = parts[Number(url.split("/").at(-1)) - 1];
    expect(blob.size).toBe(part.size);
    peak = Math.max(peak, ++inflight);
    await new Promise((resolve) => setTimeout(resolve, 5));
    inflight--;
    row.parts.push(part);
    row.receivedBytes += part.size;
    return { data: part };
  });
  mock.post.mockRejectedValue(offline);
  mock.operation.mockImplementation(async (requestId: string) => ({
    data: { requestId, state: "COMMITTED", result: { ...row, state: "BOUND", fileId: "f" } },
  }));
  const log = vi.fn();
  const result = await new MultipartUpload().start(file, policy, log, pending);
  expect(result.fileId).toBe("f");
  expect(peak).toBe(2);
  expect(mock.put.mock.calls.map((c) => c[0])).toEqual([
    "/files/v1/uploads/u/parts/2",
    "/files/v1/uploads/u/parts/3",
  ]);
  expect(log).toHaveBeenLastCalledWith(file.size);
  expect(mock.post).toHaveBeenCalledTimes(1);
  expect(mock.post.mock.calls[0][1]).toEqual({ parts, sha256: pending.sha256 });
  expect(mock.operation).toHaveBeenCalledWith(
    mock.post.mock.calls[0][2].headers["Idempotency-Key"],
  );
});
it("每片断网只补两次，每次先核对状态，不重建会话", async () => {
  const { file, pending } = await fixture();
  mock.put.mockRejectedValue(offline);
  await expect(new MultipartUpload().start(file, policy, vi.fn(), pending)).rejects.toBe(offline);
  expect(mock.get).toHaveBeenCalledTimes(4);
  expect(mock.put).toHaveBeenCalledTimes(3);
  expect(mock.post).not.toHaveBeenCalled();
});
it("已收片回包丢失时跳过重传", async () => {
  const { file, pending, row, parts } = await fixture();
  mock.put.mockImplementation(async () => {
    row.parts = parts;
    row.receivedBytes = file.size;
    throw offline;
  });
  mock.post.mockResolvedValue({ data: { ...row, state: "BOUND", fileId: "f" } });
  await new MultipartUpload().start(file, policy, vi.fn(), pending);
  expect(mock.put).toHaveBeenCalledTimes(1);
});
it("策略、用途、摘要、大小、类型、期限或回执不匹配时拒绝续传", async () => {
  const { file, pending, row, parts } = await fixture();
  for (const delta of [
    { policyId: "other" },
    { purpose: "other" },
    { contentType: "image/jpeg" },
    { sha256: "bad" },
    { size: 1 },
    { expiresAt: new Date(0).toISOString() },
    { parts: [{ ...parts[0], sha256: "bad" }] },
  ])
    expect(() => verifiedParts({ ...row, ...delta } as MultipartSession, pending, parts)).toThrow();
  await expect(
    new MultipartUpload().start(file, policy, vi.fn(), { ...pending, sha256: "bad" }),
  ).rejects.toThrow("原文件");
  expect(mock.get).not.toHaveBeenCalled();
});
it("暂停及身份变化均阻止后续请求，取消必须取得同一原单确认", async () => {
  const { file, pending } = await fixture();
  const task = new MultipartUpload();
  task.pause();
  await expect(task.start(file, policy, vi.fn(), pending)).rejects.toThrow("取消");
  const op = new MultipartUpload();
  mock.get.mockImplementation(async () => {
    mock.identity = "b";
    return { data: pending };
  });
  await expect(op.start(file, policy, vi.fn(), pending)).rejects.toThrow("取消");
  await expect(op.cancel("u")).rejects.toThrow("取消");
  expect(mock.cancel).not.toHaveBeenCalled();
  expect(mock.put).not.toHaveBeenCalled();
  mock.cancel.mockResolvedValue({ data: { uploadId: "u", state: "CANCELLED" } });
  const next = new MultipartUpload();
  await next.cancel("u");
  expect(next.requestId).toBe("");
});

it("一片断网不会提前释放仍在传输的另一片，已收片可在重开后跳过", async () => {
  const { file, pending, parts } = await fixture(step + 3);
  let finished = false;
  mock.put.mockImplementation(async (url: string, _: Blob, options: { signal: AbortSignal }) => {
    if (url.endsWith("/2")) throw offline;
    await new Promise((resolve) => setTimeout(resolve, 10));
    finished = !options.signal.aborted;
    return { data: parts[0] };
  });
  await expect(new MultipartUpload().start(file, policy, vi.fn(), pending)).rejects.toBe(offline);
  expect(finished).toBeTruthy();
  expect(mock.post).not.toHaveBeenCalled();
});

it("建单限流不自动重建，完成限流保留操作号等待核对", async () => {
  const { file, pending, row, parts } = await fixture();
  const limit = new ApiError({ kind: "http", status: 429, message: "busy" });
  mock.post.mockRejectedValue(limit);
  const op = new MultipartUpload();
  await expect(op.start(file, policy, vi.fn())).rejects.toBe(limit);
  expect(op.requestId).toBe("");
  row.parts = parts;
  row.receivedBytes = row.size;
  await expect(op.start(file, policy, vi.fn(), pending)).rejects.toBe(limit);
  expect(op.requestId).toHaveLength(36);
  expect(mock.post).toHaveBeenCalledTimes(2);
  expect(mock.operation).not.toHaveBeenCalled();
});

it("取消响应丢失后保留原键，只确认同一会话的取消结果", async () => {
  const op = new MultipartUpload();
  mock.cancel.mockRejectedValue(offline);
  await expect(op.cancel("u")).rejects.toBe(offline);
  const requestId = op.requestId;
  expect(requestId).toHaveLength(36);
  await expect(op.cancel("other")).rejects.toThrow("核对原操作");
  expect(mock.cancel).toHaveBeenCalledTimes(1);
  for (const result of [
    { uploadId: "other", state: "CANCELLED" },
    { uploadId: "u", state: "BOUND", fileId: "f" },
  ]) {
    mock.operation.mockResolvedValueOnce({ data: { requestId, state: "COMMITTED", result } });
    await expect(op.reconcile()).rejects.toThrow("待核对");
    expect(op.requestId).toBe(requestId);
  }
  const result = { uploadId: "u", state: "CANCELLED" };
  mock.operation.mockResolvedValueOnce({ data: { requestId, state: "COMMITTED", result } });
  await expect(op.reconcile()).resolves.toEqual(result);
  expect(op.requestId).toBe("");
});

it("摘要计算期间不能在同一实例并发建单或取消，完成回执必须匹配原会话", async () => {
  const { file, pending, row, parts } = await fixture();
  row.parts = parts;
  row.receivedBytes = row.size;
  mock.post.mockRejectedValue(offline);
  mock.operation.mockImplementation(async (requestId: string) => ({
    data: {
      requestId,
      state: "COMMITTED",
      result: { ...row, uploadId: "other", state: "BOUND", fileId: "f" },
    },
  }));
  const op = new MultipartUpload();
  const first = expect(op.start(file, policy, vi.fn(), pending)).rejects.toThrow("待核对");
  await expect(op.cancel("u")).rejects.toThrow("操作进行中");
  await expect(op.start(file, policy, vi.fn(), pending)).rejects.toThrow("操作进行中");
  await first;
  expect(op.requestId).toHaveLength(36);
  await expect(op.cancel("u")).rejects.toThrow("核对原操作");
  expect(mock.post).toHaveBeenCalledTimes(1);
  expect(mock.cancel).not.toHaveBeenCalled();
});
