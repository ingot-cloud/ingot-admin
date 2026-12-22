import { THUMBNAIL_TIMEOUT_MS, type ThumbnailDispatch } from "./thumbnailSlot";
import axios, { CanceledError, type AxiosAdapter, type AxiosResponse } from "axios";
import type { R } from "@ingot/http-client";
import { currentSessionContext } from "@ingot/auth-core";
import { useAuthStore, usePermissions } from "@/stores/modules/auth";
import { request } from "@/net";

export const FILE_PREFIX = "/api/file/v1";
export const BLOB_LIMIT = 64 * 1024 * 1024;
export const BATCH_LIMIT = 2 * 1024 * 1024;

/** 仅用于按已验证会话隔离待核对号，不用作授权凭据。 */
export function fileReceiptScope(): string | undefined {
  const context = currentSessionContext();
  const account = usePermissions().accountId;
  if (account && context) return JSON.stringify(["platform:file-operation", account, context]);
}

export function sessionKey(): string {
  const auth = useAuthStore();
  if (auth.switchingIdentity || auth.loggingOut) throw new CanceledError("身份切换中");
  return JSON.stringify([usePermissions().contextEpoch, currentSessionContext()]);
}

export function guard(key: string, signal?: AbortSignal): void {
  if (signal?.aborted || key !== sessionKey()) throw new CanceledError("文件请求已取消");
}

export const segment = (id: string): string => {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new Error("文件标识无效");
  return id;
};

export interface FileTarget {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

/** 超过内存接收上限时，只写入用户明确选择的流式目标。 */
export async function chooseFileTarget(
  size: number,
  name: string,
  signal: AbortSignal,
): Promise<FileTarget | undefined> {
  if (!(size > BLOB_LIMIT)) return;
  type Picker = (options: {
    suggestedName: string;
  }) => Promise<{ createWritable(): Promise<FileTarget> }>;
  const picker = (window as Window & { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (!picker) throw new Error("当前浏览器不支持大文件流式下载");
  const key = sessionKey();
  const handle = await picker.call(window, { suggestedName: name });
  guard(key, signal);
  const target = await handle.createWritable();
  try {
    guard(key, signal);
    return target;
  } catch (error) {
    await target.abort().catch(() => undefined);
    throw error;
  }
}

export async function readBounded(
  stream: ReadableStream<Uint8Array>,
  limit: number,
  expected: number | undefined,
  verify: () => void,
  target?: FileTarget,
): Promise<Blob> {
  const reader = stream.getReader();
  const chunks: BlobPart[] = [];
  let total = 0;
  try {
    if (
      expected !== undefined &&
      (!Number.isSafeInteger(expected) || expected < 0 || expected > limit)
    )
      throw new Error("当前浏览器无法保存该大小的文件");
    for (;;) {
      const { done, value } = await reader.read();
      verify();
      if (done) break;
      total += value.byteLength;
      if (total > limit || (expected !== undefined && total > expected))
        throw new Error("文件超过接收上限");
      if (target) await target.write(value);
      else chunks.push(new Uint8Array(value));
    }
    if (expected !== undefined && total !== expected) throw new Error("文件传输中断");
    verify();
    if (target) await target.close();
    return new Blob(chunks);
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function decodeError(response: AxiosResponse<unknown>): Promise<void> {
  try {
    if (response.data instanceof ReadableStream) {
      const body = await readBounded(response.data, 65536, undefined, () => undefined);
      response.data = JSON.parse(await body.text()) as unknown;
    }
  } catch {
    response.data = {};
  }
}

/** 在写入文件前核对响应区间，包括开放区间、尾部和被文件总长截短的区间。 */
function responseLength(response: AxiosResponse, range?: string): number | undefined {
  const header = response.headers["content-length"];
  const length = header === undefined ? undefined : Number(header);
  const actual = response.headers["content-range"];
  if (!range) {
    if (response.status !== 200 || actual !== undefined) throw new Error("文件响应状态异常");
    return length;
  }
  const requested = /^bytes=(\d*)-(\d*)$/i.exec(range);
  const got = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(String(actual));
  if (!requested || !got || response.status !== 206 || (!requested[1] && !requested[2]))
    throw new Error("服务器未返回指定文件区间");
  const start = Number(got[1]),
    end = Number(got[2]),
    total = Number(got[3]);
  const left = Number(requested[1]),
    right = Number(requested[2]);
  const from = requested[1] ? left : Math.max(0, total - right);
  const to = requested[1] && requested[2] ? Math.min(total - 1, right) : total - 1;
  if (
    ![left, right, start, end, total].every(Number.isSafeInteger) ||
    start !== from ||
    end !== to ||
    end < start ||
    end >= total ||
    (length !== undefined && length !== end - start + 1)
  )
    throw new Error("文件区间或长度不符");
  return end - start + 1;
}

// 仅切换 Axios 的响应读取方式，身份、挑战、错误归一化仍走宿主的同一客户端。
export async function binary(
  url: string,
  options: {
    data?: unknown;
    attempt?: (challenge: boolean) => void;
    dispatch?: ThumbnailDispatch;
    signal?: AbortSignal;
    target?: FileTarget;
    range?: string;
    head?: boolean;
  } = {},
): Promise<R<Blob>> {
  const key = sessionKey();
  const verify = () => guard(key, options.signal);
  const batch = options.data !== undefined;
  const receive: AxiosAdapter = async (config) => {
    verify();
    if (typeof ReadableStream === "undefined" || typeof fetch !== "function")
      throw new Error("当前浏览器不支持安全接收文件");
    let response: AxiosResponse<ReadableStream<Uint8Array>>;
    try {
      response = await axios.getAdapter("fetch")(config);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response) await decodeError(error.response);
      verify();
      throw error;
    }
    const type = String(response.headers["content-type"] ?? "");
    if (
      !options.head &&
      !(
        batch
          ? /^multipart\/form-data;\s*boundary=/i
          : /^(image\/(png|jpeg|webp)|application\/(octet-stream|pdf|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet))(;|$)/i
      ).test(type)
    ) {
      await response.data?.cancel();
      throw new Error("文件响应类型错误");
    }
    let expected: number | undefined;
    try {
      expected = responseLength(response, options.range);
    } catch (error) {
      await response.data?.cancel();
      throw error;
    }
    const limit = batch ? BATCH_LIMIT : options.target ? Number.MAX_SAFE_INTEGER : BLOB_LIMIT;
    const bytes = options.head
      ? new Blob()
      : await readBounded(response.data, limit, expected, verify, options.target);
    verify();
    return {
      ...response,
      data: { code: "S0200", message: "Success", data: bytes.slice(0, bytes.size, type) },
    };
  };
  const adapter: AxiosAdapter = (config) => {
    if (!options.dispatch) return receive(config);
    return options.dispatch((signal) => {
      verify();
      const intent = config.__fileIntent;
      if (
        intent &&
        (intent.page !== location.href ||
          performance.now() >= intent.deadline ||
          intent.version !== currentSessionContext())
      )
        throw new CanceledError("头像请求已失效");
      // 保留原批次信号给响应拦截器。单次收发结束时名额信号会解除关联。
      signal.throwIfAborted();
      return receive(config);
    });
  };
  try {
    return await request.rawRequest<Blob>({
      url,
      method: options.head ? "HEAD" : batch ? "POST" : "GET",
      data: options.data,
      __fileAttempt: options.attempt,
      headers: options.range ? { Range: options.range } : undefined,
      adapter,
      responseType: "stream",
      timeout: batch ? THUMBNAIL_TIMEOUT_MS : options.target ? 600000 : 120000,
      signal: options.signal,
      feedback: "silent",
      progress: "silent",
      fetchOptions: { redirect: "error" },
    });
  } catch (error) {
    await options.target?.abort().catch(() => undefined);
    throw error;
  }
}
