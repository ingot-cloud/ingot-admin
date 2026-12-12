import { base64UrlDecode } from "./base64";
import { bytesEqual } from "./bytes";
import { TransportCryptoError } from "./errors";
import { verifyKeyset, type VerifiedKeyset } from "./manifest";
import { importRsaPublicKey } from "./rsa-oaep";
import { assertSm2PublicKey } from "./sm";
import { BUILTIN_ROOT_SPKIS, MIN_GENERATION } from "./trust";
import { SUITE_RSA } from "./types";

/** 普通调用超过这个时间先刷新。刷新失败时，未过期缓存仍可用于已登录请求。 */
export const KEYSET_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000;

export type KeysetFetcher = () => Promise<string>;

export interface KeyStoreStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface KeyStoreOptions {
  fetcher: KeysetFetcher;
  storageKey?: string;
  storage?: KeyStoreStorage;
  /** 严格 base64url 的根公钥 SPKI。缺省用构建内置的占位根。 */
  roots?: readonly string[];
  minGeneration?: number;
  now?: () => number;
}

export type ActiveKey =
  | { kid: string; suite: "RSA_AES256GCM"; generation: number; publicKey: CryptoKey }
  | { kid: string; suite: "SM2_SM4GCM"; generation: number; publicKey: Uint8Array };

interface UsableKey {
  key: ActiveKey;
  payload: Uint8Array;
  acceptedAt: number;
  notBefore: number;
  expiresAt: number;
}

interface PersistedKeyset {
  jose: string;
  acceptedAt: number;
}

/**
 * 清单的唯一加载入口。网络响应和本地缓存都先验签，再读活动公钥。
 * 记住已经接受过的最高世代。更低世代拒绝。相同世代必须是同一份 payload 字节。
 */
export class KeyStore {
  private readonly fetcher: KeysetFetcher;
  private readonly storageKey?: string;
  private readonly storage?: KeyStoreStorage;
  private readonly roots: Uint8Array[];
  private readonly minGeneration: number;
  private readonly now: () => number;
  private memory?: UsableKey;
  private highestGeneration = 0;
  private highestPayload?: Uint8Array;
  private watermarkJose?: string;
  private hydrating?: Promise<void>;
  private epoch = 0;

  constructor(options: KeyStoreOptions) {
    this.fetcher = options.fetcher;
    this.storageKey = options.storageKey;
    this.storage = options.storage;
    this.minGeneration = options.minGeneration ?? MIN_GENERATION;
    if (!Number.isSafeInteger(this.minGeneration) || this.minGeneration < 1) {
      throw new TransportCryptoError("最低世代无效");
    }
    const encoded = options.roots ?? BUILTIN_ROOT_SPKIS;
    if (encoded.length === 0) throw new TransportCryptoError("清单或根公钥为空");
    this.roots = encoded.map((item) => base64UrlDecode(item));
    this.now = options.now ?? (() => Date.now());
  }

  /** 已登录请求。缓存未超过 12 小时就直接用；超过则先刷新，失败时仍可用未过期缓存。 */
  async getActiveKey(): Promise<ActiveKey> {
    await this.hydrate();
    const cached = this.usable();
    if (cached && this.now() - cached.acceptedAt <= KEYSET_REFRESH_INTERVAL_MS) {
      return cached.key;
    }
    try {
      return await this.pull();
    } catch (error) {
      const fallback = this.usable();
      if (fallback) return fallback.key;
      throw error;
    }
  }

  /**
   * 主动登录。必须向网络重新取清单。失败时不回退到缓存。
   */
  async refresh(): Promise<ActiveKey> {
    await this.hydrate();
    return this.pull();
  }

  getActiveKid(): string | undefined {
    return this.usable()?.key.kid;
  }

  private async hydrate(): Promise<void> {
    if (!this.hydrating) {
      this.hydrating = this.loadStorage().catch(() => undefined);
    }
    await this.hydrating;
  }

  private async loadStorage(): Promise<void> {
    const raw = this.readStorage();
    if (!raw) return;
    const stored = JSON.parse(raw) as PersistedKeyset;
    if (!stored || typeof stored.jose !== "string") return;
    const verified = await verifyKeyset(stored.jose, this.roots, this.seconds(), { allowExpired: true });
    if (verified.generation < this.minGeneration) return;
    this.highestGeneration = verified.generation;
    this.highestPayload = verified.payload;
    this.watermarkJose = stored.jose;
    if (verified.expired || typeof stored.acceptedAt !== "number") return;
    this.memory = {
      key: await importActive(verified),
      payload: verified.payload,
      acceptedAt: stored.acceptedAt,
      notBefore: verified.notBefore,
      expiresAt: verified.expiresAt,
    };
  }

  private async pull(): Promise<ActiveKey> {
    const epoch = ++this.epoch;
    const jose = await this.fetcher();
    const accepted = await this.accept(jose);
    if (epoch !== this.epoch && this.memory && this.memory.key.generation >= accepted.key.generation) {
      return this.memory.key;
    }
    this.memory = accepted;
    this.persist();
    return accepted.key;
  }

  private async accept(jose: string): Promise<UsableKey> {
    const verified = await verifyKeyset(jose, this.roots, this.seconds(), { allowExpired: true });
    this.enforceGeneration(verified);
    this.watermarkJose = jose;
    if (verified.expired) {
      if (this.memory && this.memory.key.generation !== verified.generation) this.memory = undefined;
      this.persist();
      throw new TransportCryptoError("清单不在有效期内");
    }
    const key = await importActive(verified);
    return {
      key,
      payload: verified.payload,
      acceptedAt: this.now(),
      notBefore: verified.notBefore,
      expiresAt: verified.expiresAt,
    };
  }

  private enforceGeneration(verified: VerifiedKeyset): void {
    if (verified.generation < this.minGeneration) {
      throw new TransportCryptoError("清单世代低于构建内置的最低世代");
    }
    if (verified.generation < this.highestGeneration) {
      throw new TransportCryptoError("清单世代低于已接受的最高世代");
    }
    if (verified.generation === this.highestGeneration) {
      if (!this.highestPayload || !bytesEqual(this.highestPayload, verified.payload)) {
        throw new TransportCryptoError("相同世代的清单 payload 不一致");
      }
      return;
    }
    this.highestGeneration = verified.generation;
    this.highestPayload = verified.payload.slice();
  }

  private usable(): UsableKey | undefined {
    if (!this.memory || !this.highestPayload) return undefined;
    if (this.memory.key.generation !== this.highestGeneration) return undefined;
    if (!bytesEqual(this.memory.payload, this.highestPayload)) return undefined;
    const seconds = this.seconds();
    if (seconds < this.memory.notBefore || seconds >= this.memory.expiresAt) return undefined;
    return this.memory;
  }

  private seconds(): number {
    return Math.floor(this.now() / 1000);
  }

  private persist(): void {
    if (!this.storageKey || !this.watermarkJose) return;
    const payload: PersistedKeyset = {
      jose: this.watermarkJose,
      acceptedAt: this.memory?.acceptedAt ?? 0,
    };
    try {
      this.resolveStorage()?.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // 浏览器禁止持久化时，仍可使用已验证的内存清单。
    }
  }

  private readStorage(): string | null {
    if (!this.storageKey) return null;
    try {
      return this.resolveStorage()?.getItem(this.storageKey) ?? null;
    } catch {
      return null;
    }
  }

  private resolveStorage(): KeyStoreStorage | undefined {
    if (!this.storageKey) return undefined;
    if (this.storage) return this.storage;
    if (typeof sessionStorage !== "undefined") return sessionStorage;
    return undefined;
  }
}

async function importActive(verified: VerifiedKeyset): Promise<ActiveKey> {
  const active = verified.keys.find((item) => item.status === "active");
  if (!active || active.kid !== verified.activeKid) {
    throw new TransportCryptoError("活动密钥不是恰好一把");
  }
  if (active.suite === SUITE_RSA) {
    return {
      kid: active.kid,
      suite: active.suite,
      generation: verified.generation,
      publicKey: await importRsaPublicKey(active.publicKey),
    };
  }
  await assertSm2PublicKey(active.publicKey);
  return {
    kid: active.kid,
    suite: "SM2_SM4GCM",
    generation: verified.generation,
    publicKey: active.publicKey,
  };
}
