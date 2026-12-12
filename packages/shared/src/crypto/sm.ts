import { concat } from "./bytes";
import { TransportCryptoError } from "./errors";

/**
 * sm-crypto-v2@2.0.2 的实际形状。
 * SM2 加密输出不含 04 前缀的 C1C3C2 十六进制；SM4-GCM 把标签和密文分开返回。
 */
interface SmCryptoModule {
  sm2: {
    doEncrypt(msg: Uint8Array, publicKey: string, cipherMode?: number): string;
    verifyPublicKey(publicKey: string): boolean;
  };
  sm3(input: Uint8Array, options?: { key: Uint8Array; mode?: "hmac" }): string;
  sm4: {
    encrypt(
      data: Uint8Array,
      key: Uint8Array,
      options: {
        mode: "gcm";
        iv: Uint8Array;
        associatedData: Uint8Array;
        output: "array";
        padding: "none";
      },
    ): { output: Uint8Array; tag: Uint8Array };
    decrypt(
      data: Uint8Array,
      key: Uint8Array,
      options: {
        mode: "gcm";
        iv: Uint8Array;
        associatedData: Uint8Array;
        tag: Uint8Array;
        output: "array";
        padding: "none";
      },
    ): Uint8Array;
  };
  hkdf(
    ikm: Uint8Array,
    salt: Uint8Array | undefined,
    info: Uint8Array | undefined,
    length: number,
  ): Uint8Array;
}

let loading: Promise<SmCryptoModule> | undefined;

/** 只有国密套件会调用。RSA 路径不触发这次加载。 */
export function loadSmCrypto(): Promise<SmCryptoModule> {
  if (!loading) {
    loading = import("sm-crypto-v2").then((mod) => mod as unknown as SmCryptoModule);
  }
  return loading;
}

export function smCryptoRequested(): boolean {
  return loading !== undefined;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/u.test(hex)) {
    throw new TransportCryptoError("国密结果不是十六进制");
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function assertSm2PublicKey(point: Uint8Array): Promise<void> {
  if (point.length !== 65 || point[0] !== 0x04) {
    throw new TransportCryptoError("SM2 公钥不是 65 字节未压缩点");
  }
  const { sm2 } = await loadSmCrypto();
  if (!sm2.verifyPublicKey(bytesToHex(point))) {
    throw new TransportCryptoError("SM2 公钥不在曲线上");
  }
}

/** 库返回 112 字节的 X||Y||C3||C2。协议要求前面加 04，总共 113 字节。 */
export async function wrapSm2Cek(point: Uint8Array, cek: Uint8Array): Promise<Uint8Array> {
  if (cek.length !== 16) throw new TransportCryptoError("国密套件的 CEK 必须是 16 字节");
  await assertSm2PublicKey(point);
  const { sm2 } = await loadSmCrypto();
  const body = hexToBytes(sm2.doEncrypt(cek, bytesToHex(point), 1));
  if (body.length !== 112) throw new TransportCryptoError("SM2 包裹不是 113 字节的 C1C3C2");
  const wrapped = new Uint8Array(113);
  wrapped[0] = 0x04;
  wrapped.set(body, 1);
  return wrapped;
}

export async function sm3Digest(data: Uint8Array): Promise<Uint8Array> {
  const { sm3 } = await loadSmCrypto();
  const digest = hexToBytes(sm3(data));
  if (digest.length !== 32) throw new TransportCryptoError("SM3 摘要长度不是 32 字节");
  return digest;
}

export async function hkdfSm3(ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const { hkdf } = await loadSmCrypto();
  const derived = hkdf(ikm, new Uint8Array(32), info, length);
  if (derived.length !== length) throw new TransportCryptoError("HKDF 输出长度不符");
  return new Uint8Array(derived);
}

export async function sealSm4Gcm(
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array,
): Promise<Uint8Array> {
  if (key.length !== 16) throw new TransportCryptoError("内容密钥长度与套件不符");
  if (iv.length !== 12) throw new TransportCryptoError("IV 必须是 12 字节");
  const { sm4 } = await loadSmCrypto();
  const result = sm4.encrypt(plaintext, key, {
    mode: "gcm",
    iv,
    associatedData: aad,
    output: "array",
    padding: "none",
  });
  if (result.tag.length !== 16) throw new TransportCryptoError("SM4 标签不是 16 字节");
  return concat([iv, result.output, result.tag]);
}

export async function openSm4Gcm(
  key: Uint8Array,
  aad: Uint8Array,
  wire: Uint8Array,
): Promise<Uint8Array> {
  if (key.length !== 16) throw new TransportCryptoError("内容密钥长度与套件不符");
  if (wire.length < 12 + 16) throw new TransportCryptoError("密文过短");
  const { sm4 } = await loadSmCrypto();
  try {
    return new Uint8Array(
      sm4.decrypt(wire.slice(12, -16), key, {
        mode: "gcm",
        iv: wire.slice(0, 12),
        associatedData: aad,
        tag: wire.slice(-16),
        output: "array",
        padding: "none",
      }),
    );
  } catch (error) {
    if (error instanceof TransportCryptoError) throw error;
    throw new TransportCryptoError("认证标签校验失败");
  }
}
