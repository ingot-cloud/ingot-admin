import { isAxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { isCancel } from "axios";
import { friendlyCryptoResponse, markResultUnknown } from "@/net/crypto-feedback";
import { defineResponseInterceptor, InterceptorOrder, isApiError } from "@ingot/http-client";
import type { R } from "@/models/net";
import { assertCurrentIdentity } from "../request/identity";
import { bindingOf, writeEnvelope } from "../request/envelope";
import {
  createEnvelope,
  observeCryptoHeaders,
  openEnvelope,
  CryptoErrorCode,
  RESULT_UNKNOWN_CODE,
} from "@ingot/shared/crypto";
import { keyStore, rawInstance } from "@/net/crypto";

function readHeader(response: AxiosResponse, name: string): string | undefined {
  const headers = response.headers as ({ get?: (header: string) => unknown } & Record<string, unknown>) | undefined;
  if (!headers) return undefined;
  const raw = typeof headers.get === "function" ? headers.get(name) : (headers[name] ?? headers[name.toLowerCase()]);
  if (raw == null || raw === false) return undefined;
  if (Array.isArray(raw)) return raw.length === 1 ? String(raw[0]) : undefined;
  return String(raw);
}

function asBytes(data: unknown): Uint8Array | undefined {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return undefined;
}

function decodeJson(data: unknown): unknown {
  if (typeof data === "string") return JSON.parse(data) as unknown;
  const bytes = asBytes(data);
  if (bytes) return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  return data;
}

function peekCode(data: unknown): string | undefined {
  try {
    const parsed = decodeJson(data);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const code = (parsed as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  } catch {
    return undefined;
  }
}

function methodOf(config: InternalAxiosRequestConfig): string {
  return (config.method ?? "").toUpperCase();
}

async function decryptInto(response: AxiosResponse, config: InternalAxiosRequestConfig): Promise<void> {
  const observed = observeCryptoHeaders((name) => readHeader(response, name));
  if (observed.kind !== "h2" || !config.__cryptoCtx) {
    throw new Error("响应没有 h2 认证标签");
  }
  const wire = asBytes(response.data);
  if (!wire) throw new Error("响应正文不是二进制");
  const plain = await openEnvelope(config.__cryptoCtx, {
    status: response.status,
    kid: observed.kid,
    hint: observed.hint,
    wire,
  });
  const parsed = JSON.parse(new TextDecoder().decode(plain)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("解密结果不是 JSON 对象");
  }
  response.data = parsed as R;
  if (observed.hint && observed.hint !== keyStore.getActiveKid()) {
    void keyStore.refresh().catch(() => undefined);
  }
}

async function retryGet(config: InternalAxiosRequestConfig): Promise<AxiosResponse<R>> {
  assertCurrentIdentity(config);
  config.__cryptoRetried = true;
  await keyStore.refresh();
  const plaintext = config.__cryptoPlaintext ?? new Uint8Array();
  const session = await createEnvelope(keyStore, bindingOf(config, plaintext), false);
  assertCurrentIdentity(config);
  writeEnvelope(config, session);
  return rawInstance.request<ArrayBuffer, AxiosResponse<R>>({
    ...config,
    data: session.body,
    responseType: "arraybuffer",
  });
}

function canRetryGet(config: InternalAxiosRequestConfig, response: AxiosResponse): boolean {
  return (
    methodOf(config) === "GET" &&
    !config.__cryptoRetried &&
    peekCode(response.data) === CryptoErrorCode.KidUnknown
  );
}

async function settle(response: AxiosResponse<R>): Promise<AxiosResponse<R>> {
  const config = response.config;
  const observed = observeCryptoHeaders((name) => readHeader(response, name));
  if (observed.kind === "rejected") return markResultUnknown(response);
  if (observed.kind === "h2") {
    try {
      await decryptInto(response, config);
      return friendlyCryptoResponse(response);
    } catch (error) {
      if (isCancel(error) || (isApiError(error) && error.cancelled)) throw error;
      return markResultUnknown(response);
    }
  }
  if (response.status === 412) {
    try {
      response.data = decodeJson(response.data) as R;
    } catch {
      return markResultUnknown(response);
    }
    return response;
  }
  if (canRetryGet(config, response)) {
    try {
      const retried = await retryGet(config);
      return settle(retried);
    } catch (error) {
      if (isCancel(error) || (isApiError(error) && error.cancelled)) throw error;
      return markResultUnknown(response);
    }
  }
  return markResultUnknown(response);
}

/**
 * 先认证再解析业务 JSON。写请求解密失败或认证前失败都是结果未知，不自动重发。
 * 只有 GET 可以在 kid 不被接受时刷新清单并重发一次。
 */
export default defineResponseInterceptor({
  name: "envelope",
  order: InterceptorOrder.response.envelope,
  async resolved(response: AxiosResponse<R>): Promise<AxiosResponse<R>> {
    if (!response.config.crypto) return response;
    const settled = await settle(response);
    if (settled.data?.code === RESULT_UNKNOWN_CODE && response.status === 412) {
      return Promise.reject(settled);
    }
    return settled;
  },
  async rejected(error: unknown): Promise<AxiosResponse<R>> {
    if (!isAxiosError<R>(error) || !error.response || !error.config?.crypto) {
      return Promise.reject(error);
    }
    if (error.response.status === 412) {
      const observed = observeCryptoHeaders((name) => readHeader(error.response as AxiosResponse, name));
      if (observed.kind !== "h2") {
        try {
          error.response.data = decodeJson(error.response.data) as R;
        } catch {
          markResultUnknown(error.response);
        }
        return Promise.reject(error);
      }
    }
    try {
      const settled = await settle(error.response);
      const recovered =
        settled !== error.response &&
        settled.status >= 200 &&
        settled.status < 300 &&
        settled.data?.code !== RESULT_UNKNOWN_CODE;
      if (recovered) return settled;
      error.response.data = settled.data;
      return Promise.reject(error);
    } catch (cause) {
      if (isCancel(cause) || (isApiError(cause) && cause.cancelled)) return Promise.reject(cause);
      markResultUnknown(error.response);
      return Promise.reject(error);
    }
  },
});
