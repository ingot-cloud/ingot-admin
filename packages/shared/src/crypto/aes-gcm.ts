import { concat } from "./bytes";
import { toArrayBufferView } from "./buffer";
import { TransportCryptoError } from "./errors";
import { requireSubtle } from "./provider";

const IV_LENGTH = 12;
const TAG_BYTES = 16;

/** AES-256-GCM。线上正文是 IV(12) || 密文 || 标签(16)。 */
export async function sealAesGcm(
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array,
): Promise<Uint8Array> {
  const encrypted = await transform("encrypt", key, iv, aad, plaintext);
  return concat([iv, encrypted]);
}

export async function openAesGcm(
  key: Uint8Array,
  aad: Uint8Array,
  wire: Uint8Array,
): Promise<Uint8Array> {
  if (wire.length < IV_LENGTH + TAG_BYTES) throw new TransportCryptoError("密文过短");
  return transform("decrypt", key, wire.slice(0, IV_LENGTH), aad, wire.slice(IV_LENGTH));
}

async function transform(
  usage: "encrypt" | "decrypt",
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  input: Uint8Array,
): Promise<Uint8Array> {
  if (key.length !== 32) throw new TransportCryptoError("内容密钥长度与套件不符");
  if (iv.length !== IV_LENGTH) throw new TransportCryptoError("IV 必须是 12 字节");
  const subtle = requireSubtle();
  const cryptoKey = await subtle.importKey("raw", toArrayBufferView(key), { name: "AES-GCM" }, false, [
    usage,
  ]);
  const params = {
    name: "AES-GCM",
    iv: toArrayBufferView(iv),
    additionalData: toArrayBufferView(aad),
    tagLength: 128,
  };
  try {
    const result =
      usage === "encrypt"
        ? await subtle.encrypt(params, cryptoKey, toArrayBufferView(input))
        : await subtle.decrypt(params, cryptoKey, toArrayBufferView(input));
    return new Uint8Array(result);
  } catch (error) {
    if (error instanceof TransportCryptoError) throw error;
    throw new TransportCryptoError(usage === "encrypt" ? "认证加密失败" : "认证标签校验失败");
  }
}
