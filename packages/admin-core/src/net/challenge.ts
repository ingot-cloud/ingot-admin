import { AxiosHeaders, CanceledError } from "axios";
import type { AxiosError, AxiosRequestConfig } from "axios";
import type { R } from "@/models/net";
import { assertCurrentIdentity } from "./interceptor/request/identity";
import { currentSessionContext } from "@ingot/auth-core";
import { ChallengeDismissed } from "@/files/preExecution";
import { ApiError } from "@ingot/http-client";
import { runGatewayChallenge } from "@ingot/shared";

type RetryFn = (config: AxiosRequestConfig) => Promise<R>;

let retryRequest: RetryFn | undefined;

export function bindChallengeRetry(retry: RetryFn): void {
  retryRequest = retry;
}

const toPlainHeaders = (existing?: AxiosRequestConfig["headers"]): Record<string, string> => {
  if (!existing) {
    return {};
  }
  const raw =
    existing instanceof AxiosHeaders ? existing.toJSON() : (existing as Record<string, unknown>);
  const result: Record<string, string> = {};
  Object.entries(raw).forEach(([key, value]) => {
    if (typeof value === "string" && value) {
      result[key] = value;
    }
  });
  return result;
};

const prepareRetryConfig = (
  config: AxiosRequestConfig,
  headers: Record<string, string>,
  retryCount: number,
): AxiosRequestConfig => {
  const next: AxiosRequestConfig = { ...config };
  next.__challengeRetryCount = retryCount;
  // 保留业务明文给拦截器重新加密。不把明文或上一份密文再提交一次。
  if (config.__cryptoPlaintext || config.__cryptoCtx) next.data = undefined;
  next.__cryptoCtx = undefined;
  next.__cryptoRetried = false;
  const kept = toPlainHeaders(next.headers);
  for (const name of Object.keys(kept)) {
    if (
      /^(in-crypto-.*|in-avatar-context(-request)?|in-vc-scope|in-vc-pass-token|content-length)$/i.test(
        name,
      )
    )
      delete kept[name];
  }
  next.headers = { ...kept, ...headers };
  return next;
};

export async function tryHandleGatewayChallenge(error: AxiosError<R>): Promise<R | undefined> {
  const config = error.config;
  if (!config) {
    return undefined;
  }
  const path = config.url?.split("?")[0] ?? "";
  const file = /^\/(api\/file|files)\/v1\//.test(path);
  const members = path === "/api/iam/v1/tenant/members" && config.method?.toUpperCase() === "GET";
  const method = config.method?.toUpperCase();
  const readPost =
    method === "POST" &&
    (path === "/api/file/v1/thumbnails/batch" ||
      /^\/api\/file\/v1\/platform\/policies\/[a-zA-Z0-9_-]+\/preview$/.test(path));
  const write = file && method !== "GET" && !readPost;
  // 配额 PUT 是带操作号的 JSON 写入。其余 PUT 仍须核对原上传单。
  const transfer =
    method === "PUT" && !/^\/api\/file\/v1\/platform\/storages\/[a-zA-Z0-9_-]+\/quota$/.test(path);
  const check = async () => {
    const intent = config.__fileIntent;
    assertCurrentIdentity(config);
    if (
      !intent ||
      intent.page !== location.href ||
      intent.version !== currentSessionContext() ||
      performance.now() >= intent.deadline ||
      config.signal?.aborted
    )
      throw new CanceledError("原请求已失效", config);
  };
  if (file || members) {
    const reply = error.response;
    const payload = reply?.data;
    const data = payload?.data as Record<string, unknown> | undefined;
    if (
      !config.__fileIntent ||
      config.skipChallenge ||
      config.__challengeRetryCount ||
      method === "HEAD" ||
      reply?.status !== 412 ||
      payload?.code !== "CHALLENGE_REQUIRED" ||
      (file && reply.headers?.["x-fc-challenge"] !== "pre-execution") ||
      !data ||
      Object.keys(data).length !== 5 ||
      data.vcType !== "image" ||
      data.checkPath !== "/vc/image/check" ||
      data.scopeParam !== "In-Vc-Scope" ||
      data.passTokenParam !== "In-Vc-Pass-Token" ||
      typeof data.scope !== "string" ||
      !/^[A-Za-z0-9_.:-]{1,128}$/.test(data.scope)
    )
      return undefined;
    await check();
    if (write) {
      if (transfer ? !config.__fileRetryCheck : !config.headers.get("Idempotency-Key"))
        return undefined;
    }
  }
  const intent = (file || members) && config.__fileIntent;
  const controller = new AbortController();
  const cancel = () => controller.abort(new CanceledError("文件请求已取消", config));
  const signal = config.signal;
  signal?.addEventListener?.("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = intent
    ? setTimeout(cancel, Math.max(0, intent.deadline - performance.now()))
    : undefined;
  const declined = () =>
    new ApiError({
      kind: "cancelled",
      code:
        method === "POST" && path === "/api/file/v1/uploads"
          ? "UploadCreationDeclined"
          : "FileWriteDeclined",
      message: "已取消原操作",
      config,
    });
  let verifying = true;
  const result = runGatewayChallenge({
    wait: {
      identity: JSON.stringify([
        config.__ingotIdentityEpoch,
        config.__ingotContextVersion ?? currentSessionContext(),
      ]),
      signal: controller.signal,
    },
    status: error.response?.status,
    body: error.response?.data,
    url: config.url,
    skip: config.skipChallenge,
    retryCount: config.__challengeRetryCount,
    retry: async (headers, nextCount) => {
      verifying = false;
      controller.signal.throwIfAborted();
      if (file || members) {
        await check();
        if (write) {
          if (!window.confirm("安全验证已通过。是否继续刚才被拦截的操作？")) {
            await check();
            throw declined();
          }
          await check();
        }
        if (write && transfer) {
          await config.__fileRetryCheck!();
          await check();
        }
        config.__fileAttempt?.(true);
      }
      if (!retryRequest) {
        return Promise.reject(new Error("挑战重试未绑定"));
      }
      return retryRequest(prepareRetryConfig(config, headers, nextCount));
    },
  });
  try {
    return await new Promise<R | undefined>((resolve, reject) => {
      const abort = () => reject(controller.signal.reason);
      controller.signal.addEventListener("abort", abort, { once: true });
      if (controller.signal.aborted) abort();
      result
        .then(resolve, reject)
        .finally(() => controller.signal.removeEventListener("abort", abort));
    });
  } catch (error) {
    if (write && verifying && error instanceof ChallengeDismissed) {
      await check();
      throw declined();
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", cancel);
  }
}
