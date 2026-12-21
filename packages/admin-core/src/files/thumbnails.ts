import { isApiError } from "@ingot/http-client";
import { BatchThumbnailsAPI, type FileRef, type FileSize } from "@/api/common/files";
import { THUMBNAIL_TIMEOUT_MS, withThumbnailSlot } from "./thumbnailSlot";
import { BATCH_LIMIT, sessionKey } from "./transport";

interface Item {
  refId: string;
  status: string;
  part?: string;
  version?: string;
  bytes?: number;
  contentType?: string;
}
const malformed = (): never => {
  throw new Error("缩略图响应无效");
};

export async function parseThumbnails(
  blob: Blob,
  refs: FileRef[],
  size: FileSize,
): Promise<Map<string, Blob>> {
  if (blob.size > BATCH_LIMIT || !/^multipart\/form-data;\s*boundary=/i.test(blob.type))
    return malformed();
  const body = await new Response(blob).formData();
  const manifest = body.get("manifest");
  if (typeof manifest !== "string" || body.getAll("manifest").length !== 1) return malformed();
  const parsed = JSON.parse(manifest) as { size: string; items: Item[] };
  if (parsed.size !== size || !Array.isArray(parsed.items) || parsed.items.length !== refs.length)
    return malformed();
  const result = new Map<string, Blob>();
  const names = new Set(["manifest"]);
  for (const [index, item] of parsed.items.entries()) {
    const ref = refs[index];
    if (!ref || ref.refId !== item.refId) return malformed();
    if (item.status === "UNAVAILABLE" || item.status === "TEMPORARY") {
      if ("part" in item || "version" in item || "bytes" in item || "contentType" in item)
        return malformed();
      continue;
    }
    if (
      item.status !== "OK" ||
      typeof item.part !== "string" ||
      !/^p(?:[0-9]|[1-4][0-9])$/.test(item.part) ||
      names.has(item.part) ||
      body.getAll(item.part).length !== 1 ||
      typeof item.version !== "string" ||
      !item.version
    )
      return malformed();
    const part = body.get(item.part);
    if (
      !(part instanceof Blob) ||
      part.type !== item.contentType ||
      !["image/jpeg", "image/webp", "image/png"].includes(part.type) ||
      part.size !== item.bytes ||
      !part.size
    )
      return malformed();
    names.add(item.part);
    if (item.version === ref.version) result.set(ref.refId, part);
  }
  body.forEach((_, name) => {
    if (!names.has(name)) malformed();
  });
  return result;
}

type Listener = (url: string | undefined) => void;
interface Entry {
  ref: FileRef;
  key: string;
  epoch: string;
  scope: number;
  size: FileSize;
  listeners: Set<Listener>;
  url?: string;
  batch?: Batch;
}
interface Batch {
  entries: Entry[];
  controller: AbortController;
  split: boolean;
  attempts: { sent: number; challenged: boolean };
  deadline: number;
}

function suggested(error: unknown, count: number): number | undefined {
  if (!isApiError(error) || error.status !== 413 || error.code !== "ThumbnailBatchTooLarge") return;
  const data = error.response?.data as { suggestedMaxItems?: unknown } | undefined;
  const n = data?.suggestedMaxItems;
  if (typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n < count) return n;
}

/** 每个宿主独立实例，仅在仍有订阅时持有 Blob URL。 */
export class ThumbnailScheduler {
  private entries = new Map<string, Entry>();
  private pending = new Set<Entry>();
  private queue: (() => void)[] = [];
  private running = 0;
  private frame?: number;
  private live = new Set<Entry>();

  subscribe(
    ref: FileRef,
    size: FileSize,
    listener: Listener,
    scope = 0,
    permissionVersion?: string,
  ): () => void {
    const epoch = sessionKey();
    const key = JSON.stringify([epoch, scope, permissionVersion, ref.refId, ref.version, size]);
    let entry = this.entries.get(key);
    if (!entry || (!scope && !this.pending.has(entry))) {
      entry = { ref, size, key, epoch, scope, listeners: new Set() };
      this.live.add(entry);
      this.entries.set(key, entry);
      this.pending.add(entry);
      this.frame ??= requestAnimationFrame(() => this.flush());
    }
    entry.listeners.add(listener);
    if (entry.url) listener(entry.url);
    return () => {
      entry.listeners.delete(listener);
      if (!entry.listeners.size) this.release(entry);
    };
  }
  clear(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    // 等待中的发送也需结束其 Promise，清理订阅会中止关联信号。
    for (const entry of this.live) {
      entry.listeners.forEach((fn) => fn(undefined));
      entry.listeners.clear();
      this.release(entry);
    }
  }
  private release(entry: Entry): void {
    if (!this.live.delete(entry)) return;
    if (this.entries.get(entry.key) === entry) this.entries.delete(entry.key);
    this.pending.delete(entry);
    if (entry.url) URL.revokeObjectURL(entry.url);
    if (entry.batch?.entries.every((e) => !e.listeners.size)) entry.batch.controller.abort();
  }
  private flush(): void {
    this.frame = undefined;
    const groups = new Map<string, Entry[]>();
    for (const entry of this.pending) {
      const key = JSON.stringify([entry.epoch, entry.scope, entry.size]);
      const items = groups.get(key) ?? [];
      if (items.length === 50 || items.some((e) => e.ref.refId === entry.ref.refId)) {
        this.enqueue(items, false);
        groups.set(key, [entry]);
      } else {
        items.push(entry);
        groups.set(key, items);
      }
    }
    this.pending.clear();
    groups.forEach((items) => this.enqueue(items, false));
  }
  private enqueue(
    entries: Entry[],
    split: boolean,
    deadline = performance.now() + THUMBNAIL_TIMEOUT_MS,
    attempts = { sent: 0, challenged: false },
  ): void {
    const batch = { entries, controller: new AbortController(), split, deadline, attempts };
    entries.forEach((e) => {
      e.batch = batch;
    });
    void this.run(batch);
  }
  private dispatch<T>(batch: Batch, send: (signal: AbortSignal) => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const start = () => {
        this.running++;
        void withThumbnailSlot(batch.controller.signal, batch.deadline, (signal) => {
          if (batch.entries[0]?.epoch !== sessionKey()) throw new Error("头像所属身份已变更");
          return send(signal);
        })
          .finally(() => {
            this.running--;
            this.queue.shift()?.();
          })
          .then(resolve, reject);
      };
      if (this.running < 2) start();
      else this.queue.push(start);
    });
  }
  private async run(batch: Batch): Promise<boolean> {
    const items = batch.entries.filter((e) => e.listeners.size);
    const first = items[0];
    if (!first) return false;
    const { signal } = batch.controller;
    const timeout = setTimeout(
      () => batch.controller.abort(),
      Math.max(0, batch.deadline - performance.now()),
    );
    try {
      if (first.epoch !== sessionKey()) return false;
      const { data } = await BatchThumbnailsAPI(
        items.map((e) => e.ref.refId),
        first.size,
        signal,
        (challenge) => {
          if (batch.attempts.sent >= 3 || (challenge && batch.attempts.challenged))
            throw new Error("本次头像请求次数已用完");
          batch.attempts.sent++;
          batch.attempts.challenged ||= challenge;
        },
        (send) => this.dispatch(batch, send),
      );
      const parts = await parseThumbnails(
        data,
        items.map((e) => e.ref),
        first.size,
      );
      if (first.epoch !== sessionKey()) return false;
      signal.throwIfAborted();
      for (const item of items) {
        if (!item.listeners.size || !this.live.has(item)) continue;
        const part = parts.get(item.ref.refId);
        if (part) item.url = URL.createObjectURL(part);
        item.listeners.forEach((fn) => fn(item.url));
      }
      return true;
    } catch (error) {
      if (!items.some((e) => e.listeners.size)) return false;
      try {
        if (first.epoch !== sessionKey()) return false;
      } catch {
        // 切换身份时 sessionKey 主动中止，禁止用原批次继续拆分。
        return false;
      }
      const n = !signal.aborted && !batch.split && suggested(error, items.length);
      if (n) {
        // 共享原始截止和三次 POST 额度。子批串行，首批失败后禁止继续。
        const firstPart = items.slice(0, n);
        const secondPart = items.slice(n, n * 2);
        const child = (entries: Entry[]) => {
          const part = { ...batch, entries, split: true, controller: new AbortController() };
          entries.forEach((item) => {
            item.batch = part;
          });
          return part;
        };
        const next = child(secondPart);
        const received = await this.run(child(firstPart));
        if (!received || batch.attempts.sent >= 3)
          secondPart.forEach((item) => item.listeners.forEach((fn) => fn(undefined)));
        else await this.run(next);
        items.slice(n * 2).forEach((e) => e.listeners.forEach((fn) => fn(undefined)));
      } else items.forEach((e) => e.listeners.forEach((fn) => fn(undefined)));
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const thumbnails = new ThumbnailScheduler();
