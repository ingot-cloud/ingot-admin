import { TransportCryptoError } from "./errors";

/**
 * 将字节数组编码为 Base64 字符串
 */
export function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * 将 Base64 字符串解码为字节数组
 */
export function base64Decode(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

/**
 * RFC 4648 第 5 节的 base64url，不带填充。
 * 出现 `+`、`/`、`=`、空白，或解码后再编码与原文不一致，都拒绝。
 */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/u, "");
}

export function base64UrlDecode(value: string): Uint8Array {
  if (typeof value !== "string" || /[+/=\s]/u.test(value) || !/^[A-Za-z0-9_-]*$/u.test(value)) {
    throw new TransportCryptoError("Base64url 不规范");
  }
  if (value.length % 4 === 1) throw new TransportCryptoError("Base64url 不规范");
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    throw new TransportCryptoError("Base64url 不规范");
  }
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (base64UrlEncode(bytes) !== value) throw new TransportCryptoError("Base64url 不规范");
  return bytes;
}
