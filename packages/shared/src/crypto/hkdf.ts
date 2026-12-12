import { buildHkdfInfo } from "./context";
import { TransportCryptoError } from "./errors";
import { hkdfSm3 } from "./sm";
import { toArrayBufferView } from "./buffer";
import { requireSubtle } from "./provider";
import { contentKeyLength, type SuiteName } from "./types";

/** RFC 5869。salt 显式传入 32 个零字节。请求和响应的方向不同，密钥也不同。 */
export async function deriveContentKey(
  suite: SuiteName,
  cek: Uint8Array,
  kid: string,
  nonce: Uint8Array,
  direction: "req" | "resp",
): Promise<Uint8Array> {
  if (cek.length !== contentKeyLength(suite)) {
    throw new TransportCryptoError("CEK 长度与套件不符");
  }
  const info = buildHkdfInfo(suite, kid, nonce, direction);
  const length = contentKeyLength(suite);
  if (suite === "RSA_AES256GCM") return hkdfSha256(cek, info, length);
  return hkdfSm3(cek, info, length);
}

async function hkdfSha256(ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const subtle = requireSubtle();
  const key = await subtle.importKey("raw", toArrayBufferView(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(32),
      info: toArrayBufferView(info),
    },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}
