import { base64UrlDecode } from "./base64";
import { bytesEqual, utf8 } from "./bytes";
import { toArrayBufferView } from "./buffer";
import { TransportCryptoError } from "./errors";
import { requireSubtle } from "./provider";

/** 头必须恰好是这一段 JSON，不能多字段，也不能换成 none。 */
export const JWS_HEADER_JSON = '{"alg":"ES256","typ":"ingot-keyset"}';

const HEADER_BYTES = utf8(JWS_HEADER_JSON);

async function verifyOne(compact: string, roots: readonly Uint8Array[]) {
  const parts = compact.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw new TransportCryptoError("JWS 段数不是 3");
  }
  const header = base64UrlDecode(parts[0]);
  if (!bytesEqual(header, HEADER_BYTES)) {
    throw new TransportCryptoError("JWS 头不符合约定");
  }
  const signature = base64UrlDecode(parts[2]);
  if (signature.length !== 64) throw new TransportCryptoError("ES256 签名不是 64 字节");
  const payload = base64UrlDecode(parts[1]);
  const signingInput = utf8(`${parts[0]}.${parts[1]}`);
  const subtle = requireSubtle();
  for (const spki of roots) {
    const key = await subtle.importKey(
      "spki",
      toArrayBufferView(spki),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const ok = await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      toArrayBufferView(signature),
      toArrayBufferView(signingInput),
    );
    if (ok) return { payload, signer: spki };
  }
  return { payload, signer: undefined };
}

/**
 * 一条紧凑 JWS，或用一个换行连接的两条。
 * 双签时逐字节核对 payload。单根过渡版本只信任自己能验证的签名。
 */
export async function verifyKeysetSignatures(
  jose: string,
  roots: readonly Uint8Array[],
): Promise<Uint8Array> {
  if (!jose || roots.length === 0) throw new TransportCryptoError("清单或根公钥为空");
  if (/[ \t\r]/u.test(jose)) throw new TransportCryptoError("清单含未约定空白");
  const lines = jose.split("\n");
  if (lines.length === 1) {
    const verified = await verifyOne(lines[0], roots);
    if (!verified.signer) throw new TransportCryptoError("清单签名无效");
    return verified.payload;
  }
  if (lines.length !== 2 || lines[0].length === 0 || lines[1].length === 0) {
    throw new TransportCryptoError("双签清单格式不正确");
  }
  const first = await verifyOne(lines[0], roots);
  const second = await verifyOne(lines[1], roots);
  if (!bytesEqual(first.payload, second.payload)) {
    throw new TransportCryptoError("双签清单的 payload 不一致");
  }
  if (first.signer && second.signer) {
    if (bytesEqual(first.signer, second.signer)) {
      throw new TransportCryptoError("双签必须来自不同根");
    }
  } else if (roots.length !== 1 || (!first.signer && !second.signer)) {
    throw new TransportCryptoError("清单签名无效");
  }
  return first.payload;
}
