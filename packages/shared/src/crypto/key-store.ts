import { importRsaPublicKey } from "./rsa-oaep";
import type { PublicKeyInfo } from "./types";

/**
 * 公钥拉取函数，由各应用注入（复用各自的 Http 实例调用 GET /crypto/public-keys）
 */
export type PublicKeyFetcher = () => Promise<PublicKeyInfo[]>;

/**
 * 可注入的存储适配器（默认 sessionStorage）
 */
export interface KeyStoreStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * KeyStore 配置项
 */
export interface KeyStoreOptions {
  fetcher: PublicKeyFetcher;
  /** 传入则启用 sessionStorage 持久化，刷新页面后可复用公钥 */
  storageKey?: string;
  storage?: KeyStoreStorage;
}

/** 默认 sessionStorage 键名 */
export const DEFAULT_PUBLIC_KEY_STORAGE_KEY = "ingot:crypto:public-key";

/**
 * sessionStorage 中持久化的公钥结构（仅存 X509 Base64，不存 CryptoKey）
 */
interface PersistedPublicKey {
  kid: string;
  publicKey: string;
  alg: string;
}

/**
 * 缓存中的活跃公钥
 */
export interface ActiveKey {
  kid: string;
  publicKey: CryptoKey;
}

/**
 * 公钥缓存与轮换管理，支持可选的 sessionStorage 持久化（各子域独立缓存）
 */
export class KeyStore {
  private readonly fetcher: PublicKeyFetcher;
  private readonly storageKey?: string;
  private readonly storage?: KeyStoreStorage;
  private active?: ActiveKey;
  private pending?: Promise<ActiveKey>;

  constructor(fetcher: PublicKeyFetcher);
  constructor(options: KeyStoreOptions);
  constructor(fetcherOrOptions: PublicKeyFetcher | KeyStoreOptions) {
    if (typeof fetcherOrOptions === "function") {
      this.fetcher = fetcherOrOptions;
      return;
    }
    this.fetcher = fetcherOrOptions.fetcher;
    this.storageKey = fetcherOrOptions.storageKey;
    this.storage = fetcherOrOptions.storage;
  }

  /**
   * 获取当前活跃公钥：内存 -> sessionStorage -> 网络拉取
   */
  async getActiveKey(): Promise<ActiveKey> {
    if (this.active) {
      return this.active;
    }
    return this.load();
  }

  /**
   * 读取当前缓存的活跃 kid（未加载时为 undefined）
   */
  getActiveKid(): string | undefined {
    return this.active?.kid;
  }

  /**
   * 强制刷新公钥缓存：清除内存与 sessionStorage，从网络重新拉取
   */
  async refresh(): Promise<ActiveKey> {
    this.active = undefined;
    this.clearPersisted();
    return this.load(true);
  }

  private clearPersisted(): void {
    if (!this.storageKey) return;
    try {
      this.resolveStorage()?.removeItem(this.storageKey);
    } catch {
      // 持久缓存不可用时，主动刷新仍直接读取网络。
    }
  }

  private load(fresh = false): Promise<ActiveKey> {
    if (!fresh && this.pending) return this.pending;
    // 刷新可以越过尚未完成的旧读取。只有当前请求可以更新缓存或清除在途标记。
    const promise = this.resolveActive(fresh)
      .then(({ key, info }) => {
        if (this.pending === promise) {
          if (info) this.persist(info);
          this.active = key;
        }
        return key;
      })
      .finally(() => {
        if (this.pending === promise) this.pending = undefined;
      });
    this.pending = promise;
    return promise;
  }

  private async resolveActive(fresh: boolean): Promise<{ key: ActiveKey; info?: PublicKeyInfo }> {
    const cached = fresh ? undefined : await this.readPersisted();
    if (cached) return { key: cached };
    const keys = await this.fetcher();
    const info = keys.find((item) => item.active) ?? (fresh ? undefined : keys[0]);
    if (!info) throw new Error("未获取到可用的服务端公钥");
    const publicKey = await importRsaPublicKey(info.publicKey);
    return { key: { kid: info.kid, publicKey }, info };
  }

  private async readPersisted(): Promise<ActiveKey | undefined> {
    if (!this.storageKey) return undefined;
    try {
      const raw = this.resolveStorage()?.getItem(this.storageKey);
      if (!raw) return undefined;
      const parsed = JSON.parse(raw) as PersistedPublicKey;
      if (!parsed.kid || !parsed.publicKey) {
        return undefined;
      }
      const publicKey = await importRsaPublicKey(parsed.publicKey);
      return { kid: parsed.kid, publicKey };
    } catch {
      // 异步导入失败时可能已有更新的缓存。由当前网络请求在成功后覆盖。
      return undefined;
    }
  }

  private persist(info: PublicKeyInfo): void {
    if (!this.storageKey) return;
    const payload: PersistedPublicKey = {
      kid: info.kid,
      publicKey: info.publicKey,
      alg: info.alg,
    };
    try {
      this.resolveStorage()?.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // 浏览器禁止持久化时，仍可使用已验证的内存公钥。
    }
  }

  private resolveStorage(): KeyStoreStorage | undefined {
    if (!this.storageKey) {
      return undefined;
    }
    if (this.storage) {
      return this.storage;
    }
    if (typeof sessionStorage !== "undefined") {
      return sessionStorage;
    }
    return undefined;
  }
}
