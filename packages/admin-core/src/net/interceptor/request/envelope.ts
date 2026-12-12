import axios from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { defineRequestInterceptor, InterceptorOrder } from "@ingot/http-client";
import {
  createEnvelope,
  type TransportBinding,
} from "@ingot/shared/crypto";
import { keyStore } from "@/net/crypto";
import { preparationFailure } from "@/net/crypto-feedback";
import { gatewayPathAndQuery } from "../../gateway-path";
import { assertCurrentIdentity } from "./identity";

const BFF_CONTEXT_HEADER = "In-Bff-Context-Version";

function headerText(headers: InternalAxiosRequestConfig["headers"], name: string): string {
  if (!headers) return "";
  const reader = headers as { get?: (header: string) => unknown };
  const raw = typeof reader.get === "function" ? reader.get(name) : undefined;
  const record = headers as unknown as Record<string, unknown>;
  const value = raw ?? record[name] ?? record[name.toLowerCase()];
  if (Array.isArray(value)) throw new Error("同名头出现多次");
  if (value == null || value === false) return "";
  return String(value);
}

function plaintextOf(data: unknown): Uint8Array {
  if (data === undefined || data === null) return new Uint8Array();
  return new TextEncoder().encode(JSON.stringify(data));
}

export function bindingOf(config: InternalAxiosRequestConfig, plaintext: Uint8Array): TransportBinding {
  const wire = axios.getUri({
    baseURL: config.baseURL,
    url: config.url,
    params: config.params,
    paramsSerializer: config.paramsSerializer,
  });
  const target = gatewayPathAndQuery(wire);
  return {
    method: (config.method ?? "GET").toUpperCase(),
    gatewayPath: target.path,
    rawQuery: target.query,
    bffContextVersion: headerText(config.headers, BFF_CONTEXT_HEADER),
    plaintext,
  };
}

export function writeEnvelope(
  config: InternalAxiosRequestConfig,
  session: Awaited<ReturnType<typeof createEnvelope>>,
): void {
  config.__cryptoCtx = session.context;
  config.headers = config.headers || {};
  const headers = config.headers as { delete?: (name: string) => void } & Record<string, unknown>;
  for (const name of ["In-Crypto-Al", "In-Crypto-En", "In-Crypto-Tag"]) {
    headers.delete?.(name);
    delete headers[name];
    delete headers[name.toLowerCase()];
  }
  for (const [key, value] of Object.entries(session.headers)) {
    config.headers[key] = value;
  }
  config.data = session.body;
  config.responseType = "arraybuffer";
  config.transformRequest = [(data: unknown) => data];
}

/**
 * 整体加密请求。业务对象在这里序列化成 UTF-8，之后 axios 不能再转成 JSON。
 * 安全上下文或清单失败时不发出正文。
 */
export default defineRequestInterceptor({
  name: "envelope",
  order: InterceptorOrder.request.envelope,
  async resolved(config: InternalAxiosRequestConfig): Promise<InternalAxiosRequestConfig> {
    if (!config.crypto) return config;
    try {
      const plaintext = config.__cryptoPlaintext ?? plaintextOf(config.data);
      config.__cryptoPlaintext = plaintext;
      const session = await createEnvelope(
        keyStore,
        bindingOf(config, plaintext),
        config.crypto.refreshKeyset === true,
      );
      assertCurrentIdentity(config);
      writeEnvelope(config, session);
      return config;
    } catch (error) {
      assertCurrentIdentity(config);
      return preparationFailure(config, error);
    }
  },
});
