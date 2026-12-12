import { TransportCryptoError } from "./errors";

/**
 * 安全上下文才有 WebCrypto。非 HTTPS 且非 localhost 时直接失败，不降级。
 */
export function isCryptoSupported(): boolean {
  return (
    globalThis.isSecureContext === true &&
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.subtle !== "undefined"
  );
}

export function requireSubtle(): SubtleCrypto {
  if (!isCryptoSupported()) {
    throw new TransportCryptoError("当前页面不是安全上下文，已停止加密");
  }
  return globalThis.crypto.subtle;
}

/** 只使用 crypto.getRandomValues。拿不到密码学随机数时失败，不改用 Math.random。 */
export function randomBytes(length: number): Uint8Array {
  if (
    typeof globalThis.crypto === "undefined" ||
    typeof globalThis.crypto.getRandomValues !== "function"
  ) {
    throw new TransportCryptoError("当前环境没有密码学随机数，已停止加密");
  }
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}
