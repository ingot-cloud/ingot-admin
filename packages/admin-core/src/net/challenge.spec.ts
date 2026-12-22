import type { AxiosError, AxiosRequestConfig } from "axios";
import { ChallengeDismissed } from "@/files/preExecution";
import { AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { R } from "@ingot/http-client";

const runGatewayChallenge = vi.fn();
vi.mock("@ingot/auth-core", () => ({ currentSessionContext: () => "v1" }));
vi.mock("./interceptor/request/identity", () => ({ assertCurrentIdentity: vi.fn() }));

vi.mock("@ingot/shared", () => ({
  runGatewayChallenge: (...args: unknown[]) => runGatewayChallenge(...args),
}));

const { bindChallengeRetry, tryHandleGatewayChallenge } = await import("./challenge");

describe("412 挑战重试", () => {
  beforeEach(() => {
    runGatewayChallenge.mockReset();
  });

  it("挑战通过后生成新请求，不把明文再提交一次", async () => {
    const retry = vi.fn(async (config: AxiosRequestConfig) => ({
      code: "S0200",
      message: "ok",
      data: { retried: true },
      config,
    }));
    bindChallengeRetry(retry);

    runGatewayChallenge.mockImplementation(
      async ({
        retry: next,
      }: {
        retry: (headers: Record<string, string>, count: number) => Promise<R>;
      }) => next({ "X-Pass": "token" }, 1),
    );

    const error = {
      config: {
        url: "/api/me",
        data: new ArrayBuffer(8),
        __cryptoPlaintext: new TextEncoder().encode(JSON.stringify({ name: "plain" })),
        headers: new AxiosHeaders({
          "In-Crypto-No": "old-nonce",
          "In-Crypto-Tag": "old-tag",
          "In-Crypto-Md": "h2",
        }),
      },
      response: { status: 412, data: { code: "CHALLENGE_REQUIRED" } },
    } as AxiosError<R>;

    const result = await tryHandleGatewayChallenge(error);
    expect(retry).toHaveBeenCalledTimes(1);
    const retriedConfig = retry.mock.calls[0][0];
    expect(retriedConfig.data).toBeUndefined();
    expect(retriedConfig.__cryptoPlaintext).toEqual(
      new TextEncoder().encode(JSON.stringify({ name: "plain" })),
    );
    expect(retriedConfig.headers["In-Crypto-Tag"]).toBeUndefined();
    expect(retriedConfig.headers["In-Crypto-No"]).toBeUndefined();
    expect(retriedConfig.headers["in-crypto-no"]).toBeUndefined();
    expect(retriedConfig.__cryptoCtx).toBeUndefined();
    expect(retriedConfig.__challengeRetryCount).toBe(1);
    expect(result).toMatchObject({ data: { retried: true } });
  });

  it("非挑战错误不重试", async () => {
    runGatewayChallenge.mockResolvedValue(undefined);
    const error = {
      config: { url: "/api/me" },
      response: { status: 500, data: {} },
    } as AxiosError<R>;
    await expect(tryHandleGatewayChallenge(error)).resolves.toBeUndefined();
  });
});

describe("文件入口的挑战边界", () => {
  const submit = vi.fn();
  const confirm = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("location", { href: "https://tenant.test/members" });
    vi.stubGlobal("window", { confirm });
    confirm.mockReset().mockReturnValue(true);
    submit.mockReset();
    bindChallengeRetry(submit);
    runGatewayChallenge
      .mockReset()
      .mockImplementation(({ retry }) =>
        retry({ "In-Vc-Scope": "use", "In-Vc-Pass-Token": "new" }, 1),
      );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const failure = (method = "POST", url = "/api/file/v1/thumbnails/batch") =>
    ({
      config: {
        method,
        url,
        data: '{"refIds":["one"]}',
        headers: new AxiosHeaders({
          Range: "bytes=1-2",
          "In-Avatar-Context": "old",
          "in-avatar-context-REQUEST": "old",
          "in-vc-pass-token": "old",
          "Idempotency-Key": "operation",
        }),
        __fileIntent: { page: location.href, version: "v1", deadline: performance.now() + 30000 },
      },
      response: {
        status: 412,
        headers: { "x-fc-challenge": "pre-execution" },
        data: {
          code: "CHALLENGE_REQUIRED",
          data: {
            vcType: "image",
            scope: "use",
            checkPath: "/vc/image/check",
            scopeParam: "In-Vc-Scope",
            passTokenParam: "In-Vc-Pass-Token",
          },
        },
      },
    }) as unknown as AxiosError<R>;

  it("策略预览是无操作号的只读 POST，写操作仍要求原键", async () => {
    const preview = failure("POST", "/api/file/v1/platform/policies/PUBLIC_RESOURCE/preview");
    preview.config!.headers.delete("Idempotency-Key");
    await tryHandleGatewayChallenge(preview);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    const write = failure("POST", "/api/file/v1/platform/files/id/disable");
    write.config!.headers.delete("Idempotency-Key");
    await tryHandleGatewayChallenge(write);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("挑战未完成时取消立即结束本次等待，迟到的验证码不能重发", async () => {
    const controller = new AbortController();
    const pending = failure();
    pending.config!.signal = controller.signal;
    let finish!: () => Promise<R>;
    runGatewayChallenge.mockImplementationOnce(
      ({ retry }) =>
        new Promise((resolve, reject) => {
          finish = () => retry({}, 1).then(resolve, reject);
        }),
    );
    const call = tryHandleGatewayChallenge(pending);
    await vi.waitFor(() => expect(finish).toBeDefined());
    controller.abort();
    await expect(call).rejects.toThrow("取消");
    await finish();
    expect(submit).not.toHaveBeenCalled();
  });

  it("原正文和区间保留一次，移除旧的头像头和通行证", async () => {
    const error = failure();
    await tryHandleGatewayChallenge(error);
    const sent = submit.mock.calls[0][0];
    expect(sent.data).toEqual(error.config!.data);
    expect(sent.headers).toEqual({
      Range: "bytes=1-2",
      "Idempotency-Key": "operation",
      "In-Vc-Scope": "use",
      "In-Vc-Pass-Token": "new",
    });
    await tryHandleGatewayChallenge({ ...error, config: sent } as AxiosError<R>);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("无前置证明、恶意路径、HEAD 或取消时不重复提交", async () => {
    const untrusted = failure();
    delete untrusted.response!.headers["x-fc-challenge"];
    await tryHandleGatewayChallenge(untrusted);
    const bad = failure();
    Object.assign(bad.response!.data.data as object, { checkPath: "https://other.test" });
    await tryHandleGatewayChallenge(bad);
    await tryHandleGatewayChallenge(failure("HEAD"));
    expect(runGatewayChallenge).not.toHaveBeenCalled();
    confirm.mockReturnValue(false);
    await expect(
      tryHandleGatewayChallenge(failure("POST", "/api/file/v1/uploads")),
    ).rejects.toMatchObject({
      kind: "cancelled",
      code: "UploadCreationDeclined",
      cancelled: true,
      message: "已取消原操作",
    });
    expect(runGatewayChallenge).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
  });

  it.each([
    ["POST", "/api/file/v1/uploads", "UploadCreationDeclined"],
    ["POST", "/api/file/v1/uploads/id/complete", "FileWriteDeclined"],
    ["DELETE", "/api/file/v1/uploads/id", "FileWriteDeclined"],
    ["PUT", "/files/v1/uploads/id", "FileWriteDeclined"],
    ["PUT", "/api/file/v1/platform/storages/default/quota", "FileWriteDeclined"],
    ["PATCH", "/api/file/v1/platform/files/id", "FileWriteDeclined"],
  ])("关闭滑块和明确拒绝 %s %s 只标记原步骤", async (method, path, code) => {
    const pending = failure(method, path);
    const check = vi.fn();
    pending.config!.__fileRetryCheck = check;
    runGatewayChallenge.mockRejectedValueOnce(new ChallengeDismissed());
    await expect(tryHandleGatewayChallenge(pending)).rejects.toMatchObject({
      kind: "cancelled",
      code,
    });
    confirm.mockReturnValueOnce(false);
    await expect(tryHandleGatewayChallenge(pending)).rejects.toMatchObject({
      kind: "cancelled",
      code,
    });
    expect(check).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("重发后出现的取消不能伪装成未执行", async () => {
    const pending = failure("POST", "/api/file/v1/uploads");
    const failureAfterRetry = new ChallengeDismissed();
    submit.mockRejectedValueOnce(failureAfterRetry);
    await expect(tryHandleGatewayChallenge(pending)).rejects.toBe(failureAfterRetry);
  });

  it("无外部取消信号时，原始截止仍会结束弹窗等待", async () => {
    vi.useFakeTimers();
    try {
      const pending = failure("GET", "/api/file/v1/platform/files");
      let waitSignal: AbortSignal | undefined;
      runGatewayChallenge.mockImplementationOnce(({ wait }) => {
        waitSignal = wait.signal;
        return new Promise(() => {});
      });
      pending.config!.__fileIntent!.deadline = performance.now() + 2000;
      const call = expect(tryHandleGatewayChallenge(pending)).rejects.toThrow("取消");
      await vi.advanceTimersByTimeAsync(2001);
      await call;
      expect(waitSignal?.aborted).toBe(true);
      expect(submit).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("配额 PUT 只凭原操作号与明确确认继续，不能放宽其他 PUT", async () => {
    const path = "/api/file/v1/platform/storages/default/quota";
    const missing = failure("PUT", path);
    missing.config!.headers.delete("Idempotency-Key");
    await tryHandleGatewayChallenge(missing);
    await tryHandleGatewayChallenge(failure("PUT", path + "/extra"));
    expect(submit).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    const original = failure("PUT", path);
    original.config!.data = '{"expectedVersion":"0","limitBytes":20,"reason":"调整"}';
    await tryHandleGatewayChallenge(original);
    expect(confirm).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledOnce();
    const sent = submit.mock.calls[0][0];
    expect(sent.headers["Idempotency-Key"]).toBe("operation");
    expect(sent.data).toBe(original.config!.data);
    expect(sent.__challengeRetryCount).toBe(1);
  });

  it("PUT 查原单后再次校验所属页面和身份", async () => {
    const error = failure("PUT", "/files/v1/uploads/id");
    await tryHandleGatewayChallenge(error);
    expect(submit).not.toHaveBeenCalled();
    const check = vi.fn().mockResolvedValue(undefined);
    error.config!.__fileRetryCheck = check;
    await tryHandleGatewayChallenge(error);
    expect(check).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(1);
    check.mockImplementationOnce(async () => {
      error.config!.__fileIntent!.version = "v0";
    });
    await expect(tryHandleGatewayChallenge(error)).rejects.toThrow("已失效");
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
