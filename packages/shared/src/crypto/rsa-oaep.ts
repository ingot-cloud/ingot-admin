import { toArrayBufferView } from "./buffer";
import { TransportCryptoError } from "./errors";
import { requireSubtle } from "./provider";

const RSA_MODULUS_BITS = 2048;
const WRAPPED_LENGTH = 256;

/** 导入 2048 位 SPKI，用于 RSA-OAEP SHA-256。MGF1 也是 SHA-256。 */
export async function importRsaPublicKey(spki: Uint8Array): Promise<CryptoKey> {
  const subtle = requireSubtle();
  let key: CryptoKey;
  try {
    key = await subtle.importKey(
      "spki",
      toArrayBufferView(spki),
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"],
    );
  } catch {
    throw new TransportCryptoError("RSA 公钥无法解析");
  }
  const modulusLength = (key.algorithm as RsaHashedKeyAlgorithm).modulusLength;
  if (modulusLength !== RSA_MODULUS_BITS) {
    throw new TransportCryptoError("RSA 公钥不是 2048 位");
  }
  return key;
}

/** 包裹 32 字节 CEK。结果必须是 256 字节。 */
export async function wrapRsaCek(cek: Uint8Array, publicKey: CryptoKey): Promise<Uint8Array> {
  if (cek.length !== 32) throw new TransportCryptoError("RSA 套件的 CEK 必须是 32 字节");
  const subtle = requireSubtle();
  const wrapped = new Uint8Array(
    await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, toArrayBufferView(cek)),
  );
  if (wrapped.length !== WRAPPED_LENGTH) {
    throw new TransportCryptoError("RSA 包裹不是 256 字节");
  }
  return wrapped;
}
