// @vitest-environment node
import { ApiError, type R } from "@ingot/http-client";
import { beforeEach, afterEach, it, vi, expect } from "vitest";
import { parseThumbnails, ThumbnailScheduler } from "./thumbnails";

const state = vi.hoisted(() => ({ batch: vi.fn(), epoch: 1 }));
vi.mock("@/api/common/files", () => ({
  BatchThumbnailsAPI: (
    ids: string[],
    size: string,
    _signal: AbortSignal,
    attempt: (challenge: boolean) => void,
    dispatch: import("./thumbnailSlot").ThumbnailDispatch,
  ) => {
    attempt(false);
    return dispatch((signal) => state.batch(ids, size, signal, attempt, dispatch));
  },
}));
vi.mock("./transport", () => ({
  sessionKey: () => String(state.epoch),
  BATCH_LIMIT: 2 * 1024 * 1024,
}));

const ref = (i: number) => ({ refId: "r" + i, version: "1" });
let frame: FrameRequestCallback;
let scheduler: ThumbnailScheduler;
const listen = (n: number) => {
  for (let i = 0; i < n; i++) scheduler.subscribe(ref(i), "SMALL", vi.fn());
  frame(0);
};
beforeEach(() => {
  scheduler = new ThumbnailScheduler();
  state.batch.mockReset().mockRejectedValue(new Error("unavailable"));
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frame = cb;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  scheduler.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([1, 10, 50, 51])("将同帧 %i 个头像每 50 个分批", (n) => {
  listen(n);
  expect(state.batch.mock.calls.map((args) => args[0].length)).toEqual(n <= 50 ? [n] : [50, 1]);
});
it("同图去重、规格隔离、最后一个订阅取消才终止", () => {
  const a = scheduler.subscribe(ref(1), "SMALL", vi.fn());
  const b = scheduler.subscribe(ref(1), "SMALL", vi.fn());
  scheduler.subscribe(ref(1), "LARGE", vi.fn());
  frame(0);
  expect(state.batch.mock.calls.map((args) => args.slice(0, 2))).toEqual([
    [["r1"], "SMALL"],
    [["r1"], "LARGE"],
  ]);
  const signal = state.batch.mock.calls[0]?.[2] as AbortSignal;
  a();
  expect(signal.aborted).toBe(false);
  b();
  expect(signal.aborted).toBe(true);
});
it.each([
  [5, 2, 2],
  [5, 0, 1],
  [5, 5, 1],
  [1, 1, 1],
  [5, -1, 1],
  [5, 2.5, 1],
])("仅对合法专码拆一次 %i / %i", async (n, limit, calls) => {
  state.batch.mockRejectedValue(
    new ApiError({
      message: "test",
      kind: "http",
      status: 413,
      code: limit === -1 ? "FileLimitExceeded" : "ThumbnailBatchTooLarge",
      response: { data: { suggestedMaxItems: limit === -1 ? 2 : limit } } as R,
    }),
  );
  listen(n);
  await new Promise((r) => setTimeout(r, 10));
  expect(state.batch).toHaveBeenCalledTimes(calls);
  if (calls === 2) expect(state.batch.mock.calls.map((args) => args[0].length)).toEqual([5, 2]);
});

it.each([
  { status: 429, code: "FileThrottled" },
  { status: 503, code: "AuthorizationUnavailable" },
  { status: 503, code: "S0001" },
])("$status $code 时 50 项全部占位，不拆分或自动重试", async ({ status, code }) => {
  state.batch.mockRejectedValue(
    new ApiError({
      message: "test",
      kind: "http",
      status,
      code,
      response: { data: { suggestedMaxItems: 25 } } as R,
    }),
  );
  const show = vi.fn();
  for (let i = 0; i < 50; i++) scheduler.subscribe(ref(i), "SMALL", show);
  frame(0);
  await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(50));
  expect(show.mock.calls.every(([url]) => url === undefined)).toBe(true);
  expect(state.batch).toHaveBeenCalledTimes(1);
});

async function payload(parts = 1) {
  const body = new FormData();
  body.append(
    "manifest",
    JSON.stringify({
      size: "SMALL",
      items: [
        { refId: "r1", status: "OK", version: "1", part: "p0", bytes: 1, contentType: "image/png" },
        { refId: "r2", status: "UNAVAILABLE" },
        { refId: "r3", status: "TEMPORARY" },
      ],
    }),
  );
  for (let n = 0; n < parts; n++)
    body.append("p0", new Blob(["x"], { type: "image/png" }), "t.png");
  return new Response(body).blob();
}
it("按版本关联，单项失败占位，缺段、重复和超限拒绝", async () => {
  const refs = [ref(1), ref(2), ref(3)];
  const valid = await payload();
  expect((await parseThumbnails(valid, refs, "SMALL")).size).toBe(1);
  expect(
    (await parseThumbnails(valid, [{ refId: "r1", version: "2" }, ref(2), ref(3)], "SMALL")).size,
  ).toBe(0);
  for (const invalid of [
    await payload(0),
    await payload(2),
    new Blob([new Uint8Array(2097153)], { type: valid.type }),
  ])
    await expect(parseThumbnails(invalid, refs, "SMALL")).rejects.toThrow();
});
it("旧身份的迟到响应不创建 Blob URL，清理释放已显示的资源", async () => {
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  const release = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  state.batch.mockResolvedValue({ data: await payload() });
  const subscribe = () => {
    for (const i of [1, 2, 3]) scheduler.subscribe(ref(i), "SMALL", vi.fn());
    frame(0);
  };
  subscribe();
  state.epoch++;
  await new Promise((r) => setTimeout(r, 20));
  expect(create).not.toHaveBeenCalled();
  scheduler.clear();
  subscribe();
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  scheduler.clear();
  expect(release).toHaveBeenCalledWith("blob:test");
});

it("同页复用，授权周期变更后仍有旧订阅也需重新判定", async () => {
  state.batch.mockResolvedValue({ data: await payload() });
  const listenPage = (scope: number, listener: ReturnType<typeof vi.fn>) => {
    for (const i of [1, 2, 3])
      scheduler.subscribe(ref(i), "SMALL", i === 1 ? listener : vi.fn(), scope);
  };
  const first = vi.fn();
  listenPage(1, first);
  frame(0);
  await vi.waitFor(() => expect(first).toHaveBeenCalledOnce());
  const duplicate = vi.fn();
  scheduler.subscribe(ref(1), "SMALL", duplicate, 1);
  expect(duplicate.mock.calls[0]?.[0]).toBe(first.mock.calls[0]?.[0]);
  const refreshed = vi.fn();
  state.batch.mockRejectedValue(new Error("denied"));
  listenPage(2, refreshed);
  expect(refreshed).not.toHaveBeenCalled();
  frame(0);
  await vi.waitFor(() => expect(refreshed).toHaveBeenCalledWith(undefined));
  expect(state.batch).toHaveBeenCalledTimes(2);
});

it("慢响应占满本页两个名额时，排队中的第三批也按原截止时间结束", async () => {
  vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
  try {
    state.batch.mockImplementation(
      (_ids, _size, signal: AbortSignal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason)),
        ),
    );
    const listeners = Array.from({ length: 150 }, () => vi.fn());
    listeners.forEach((listener, i) => scheduler.subscribe(ref(i), "SMALL", listener));
    frame(0);
    expect(state.batch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2501);
    expect(state.batch).toHaveBeenCalledTimes(2);
    for (const listener of listeners) expect(listener).toHaveBeenCalledWith(undefined);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it("跨标签等待期间身份切换，取得名额后不再发旧身份请求", async () => {
  const request = vi.fn(async (_name, _options, callback) => {
    state.epoch++;
    return callback({});
  });
  vi.stubGlobal("navigator", { locks: { request } });
  listen(50);
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(state.batch).not.toHaveBeenCalled();
});

it("两个跨页名额都忙，卸载会取消等待且不发请求", async () => {
  let waiting: AbortSignal | undefined;
  const request = vi.fn(async (_name, options, callback) => {
    if (options.ifAvailable) return callback(null);
    const signal: AbortSignal = options.signal;
    waiting = signal;
    return new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason)),
    );
  });
  vi.stubGlobal("navigator", { locks: { request } });
  listen(1);
  await vi.waitFor(() => expect(waiting).toBeDefined());
  scheduler.clear();
  expect(waiting?.aborted).toBe(true);
  expect(state.batch).not.toHaveBeenCalled();
});

it("413 首个子批的部分项不可用或版本变化不妨碍第二个子批", async () => {
  state.batch
    .mockRejectedValueOnce(
      new ApiError({
        message: "split",
        kind: "http",
        status: 413,
        code: "ThumbnailBatchTooLarge",
        response: { data: { suggestedMaxItems: 3 } } as R,
      }),
    )
    .mockResolvedValueOnce({ data: await payload() });
  const calls = Array.from({ length: 6 }, () => vi.fn());
  calls.forEach((fn, i) => scheduler.subscribe(ref(i + 1), "SMALL", fn));
  frame(0);
  await vi.waitFor(() => expect(state.batch).toHaveBeenCalledTimes(3));
  expect(state.batch.mock.calls[2]?.[0]).toEqual(["r4", "r5", "r6"]);
  expect(calls[0]).toHaveBeenCalledWith(expect.stringMatching(/^blob:/));
  expect(calls[1]).toHaveBeenCalledWith(undefined);
});

it("一次挑战后重新申请跨页名额，排队时身份变更不能继续", async () => {
  const request = vi.fn(async (_name, _options, callback) => callback({}));
  vi.stubGlobal("navigator", { locks: { request } });
  listen(1);
  await vi.waitFor(() => expect(state.batch).toHaveBeenCalledOnce());
  const dispatch = state.batch.mock.calls[0]![4];
  const retry = vi.fn().mockResolvedValue(undefined);
  state.epoch++;
  await expect(dispatch(retry)).rejects.toThrow("身份已变更");
  expect(request).toHaveBeenCalledTimes(2);
  expect(retry).not.toHaveBeenCalled();
});
