import axios from "axios";
import type { AxiosResponse } from "axios";
import {
  KeyStore,
  JOSE_CONTENT_TYPE,
  DEFAULT_HEADER_NAMES,
  type CryptoHeaderNames,
} from "@ingot/shared/crypto";
import { getAdminRuntimeConfig } from "@/runtime";

export const PUBLIC_KEYS_PATH = "/api/crypto/public-keys";

/** 协议头名称。h2 不使用 Al / En。 */
export const cryptoHeaderNames: CryptoHeaderNames = DEFAULT_HEADER_NAMES;

function publicKeysUrl(): string {
  const base = getAdminRuntimeConfig().net.baseURL ?? "";
  if (!base) return PUBLIC_KEYS_PATH;
  return `${base.replace(/\/$/u, "")}${PUBLIC_KEYS_PATH}`;
}

/** 清单正文是 application/jose 原文，不是 R<>。 */
export async function fetchKeyset(): Promise<string> {
  const response = await fetch(publicKeysUrl(), {
    method: "GET",
    headers: { Accept: JOSE_CONTENT_TYPE },
    credentials: "same-origin",
  });
  if (!response.ok) throw new Error("公钥清单获取失败");
  const type = response.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes(JOSE_CONTENT_TYPE)) {
    throw new Error("公钥清单的 Content-Type 不是 application/jose");
  }
  return response.text();
}

const createKeyStore = (): KeyStore =>
  new KeyStore({
    fetcher: fetchKeyset,
    storageKey: `${getAdminRuntimeConfig().storage.storePrefix}:crypto:public-key`,
  });

/** 清单缓存。登录刷新和普通读取都只经过这一份 KeyStore。 */
export let keyStore = createKeyStore();

export const rebindKeyStore = (): void => {
  keyStore = createKeyStore();
};

/** 未经业务拦截器处理的实例，只用于 GET 在 kid 不被接受后的那一次重发。 */
export const rawInstance = axios.create();

export function readCryptoHeader(response: AxiosResponse, name: string): string | undefined {
  const headers = response.headers as { get?: (header: string) => unknown } & Record<string, unknown>;
  const raw = typeof headers?.get === "function" ? headers.get(name) : headers?.[name.toLowerCase()];
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw) && raw.length === 1) return String(raw[0]);
  return undefined;
}
