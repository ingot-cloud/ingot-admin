import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import { isApiError, type R } from "@ingot/http-client";
import { request } from "@/net";
import { CancelUploadAPI, FileOperationAPI, type FileUpload } from "@/api/common/files";
import { FILE_PREFIX, guard, segment, sessionKey } from "./transport";
import { fileWriteDeclined } from "./preExecution";

const path = FILE_PREFIX + "/uploads";
const step = 8 * 1024 * 1024;
export interface UploadPart {
  partNo: number;
  size: number;
  sha256: string;
}
export interface PendingUpload {
  uploadId: string;
  purpose: "platform-file-upload";
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  policyId: string;
  receivedBytes: number;
  expiresAt: string;
  state: FileUpload["state"];
}
export interface MultipartSession extends Omit<PendingUpload, "filename"> {
  mode: "MULTIPART";
  partSize: number;
  parts: UploadPart[];
  fileId?: string;
}
export interface MultipartPage {
  items: PendingUpload[];
  page: number;
  pageSize: number;
  total: string;
  multipartEnabled?: boolean;
}
export function MultipartListAPI(page: number, signal?: AbortSignal): Promise<R<MultipartPage>> {
  return request.get(
    path,
    { mode: "MULTIPART", page, pageSize: 10 },
    { signal, feedback: "silent" },
  );
}
export function MultipartStatusAPI(id: string, signal: AbortSignal): Promise<R<MultipartSession>> {
  return request.get(path + "/" + segment(id), undefined, { signal, feedback: "silent" });
}

export async function fileHashes(file: File, check: () => void) {
  if (
    !file.size ||
    file.size > 1024 * 1024 * 1024 ||
    ![
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ].includes(file.type)
  )
    throw new Error("请选择大小有效的 PDF 或 XLSX 文档");
  const hash = sha256.create();
  const parts: UploadPart[] = [];
  for (let i = 0; i < file.size; i += step) {
    check();
    const buffer = new Uint8Array(await file.slice(i, i + step).arrayBuffer());
    check();
    hash.update(buffer);
    parts.push({
      partNo: parts.length + 1,
      size: buffer.length,
      sha256: bytesToHex(sha256(buffer)),
    });
  }
  return { sha256: bytesToHex(hash.digest()), parts };
}
function same(a: UploadPart, b?: UploadPart) {
  return a.partNo === b?.partNo && a.size === b.size && a.sha256 === b.sha256;
}
export function verifiedParts(
  row: MultipartSession,
  declared: Pick<PendingUpload, "contentType" | "size" | "policyId" | "sha256">,
  parts: UploadPart[],
) {
  if (
    row.mode !== "MULTIPART" ||
    row.purpose !== "platform-file-upload" ||
    row.size !== declared.size ||
    row.policyId !== declared.policyId ||
    row.contentType !== declared.contentType ||
    row.sha256 !== declared.sha256 ||
    row.partSize !== step ||
    !(Date.parse(row.expiresAt) > Date.now())
  )
    throw new Error("文件、用途或策略与原单不符，或会话已过期");
  const done = new Set<number>();
  let bytes = 0;
  for (const p of row.parts) {
    if (!same(p, parts[p.partNo - 1]) || done.has(p.partNo))
      throw new Error("已收分片与所选文件不一致");
    done.add(p.partNo);
    bytes += p.size;
  }
  if (bytes !== row.receivedBytes) throw new Error("服务端分片信息不完整，请重新核对原单");
  return done;
}

/** 一次尝试绑定原身份，暂停仅终止在途请求。原始文件和分片均不持久化。 */
export class MultipartUpload {
  private readonly identity = sessionKey();
  private readonly controller = new AbortController();
  private pending?: { key: string; uploadId?: string; cancel?: boolean };
  private running = false;
  get requestId() {
    return this.pending?.key ?? "";
  }

  private async run<T>(action: () => Promise<T>) {
    if (this.running) throw new Error("已有操作进行中");
    this.running = true;
    try {
      return await action();
    } finally {
      this.running = false;
    }
  }
  private check = () => guard(this.identity, this.controller.signal);
  pause() {
    this.controller.abort();
  }
  reconcile() {
    return this.run(() => this.lookup());
  }
  private async lookup() {
    guard(this.identity);
    if (!this.pending) throw new Error("没有待核对的操作");
    const { key, uploadId, cancel } = this.pending;
    const op = (await FileOperationAPI<MultipartSession>(key)).data;
    guard(this.identity);
    if (op.requestId !== key || op.state === "PENDING") throw new Error("操作仍待核对");
    if (op.state === "FAILED") {
      this.pending = undefined;
      throw new Error("原操作失败，请刷新会话");
    }
    if (
      op.state !== "COMMITTED" ||
      !op.result?.uploadId ||
      (uploadId && op.result.uploadId !== uploadId) ||
      (cancel && op.result.state !== "CANCELLED") ||
      (uploadId && !cancel && (op.result.state !== "BOUND" || !op.result.fileId))
    )
      throw new Error("原操作结果待核对");
    this.pending = undefined;
    return op.result;
  }
  private async write(url: string, body: unknown, uploadId?: string) {
    this.check();
    const key = crypto.randomUUID();
    this.pending = { key, uploadId };
    try {
      const response = await request.post<MultipartSession>(url, body, {
        headers: { "Idempotency-Key": key },
        signal: this.controller.signal,
        timeout: 120000,
      });
      this.check();
      if (!response.data?.uploadId || (uploadId && response.data.uploadId !== uploadId))
        return this.lookup();
      this.pending = undefined;
      return response.data;
    } catch (error) {
      if (isApiError(error) && error.status === 429) {
        // 未发出上传单时不自动重建，校验中的操作保留原键。
        if (url === path) this.pending = undefined;
        throw error;
      }
      if (
        fileWriteDeclined(error, true) ||
        fileWriteDeclined(error) ||
        (isApiError(error) &&
          error.status &&
          error.status < 500 &&
          ![408, 409, 429].includes(error.status))
      ) {
        this.pending = undefined;
        throw error;
      }
      this.check();
      return this.lookup();
    }
  }
  cancel(id: string) {
    return this.run(() => this.cancelUpload(id));
  }
  private async cancelUpload(id: string) {
    this.check();
    if (this.pending) throw new Error("请先核对原操作");
    const key = crypto.randomUUID();
    this.pending = { key, uploadId: id, cancel: true };
    const { data } = await CancelUploadAPI(id, key, this.controller.signal).catch(
      (error: unknown) => {
        if (
          fileWriteDeclined(error) ||
          (isApiError(error) && error.status && error.status < 500 && error.status !== 408)
        )
          this.pending = undefined;
        throw error;
      },
    );
    this.check();
    if (data.uploadId !== id || data.state !== "CANCELLED") throw new Error("取消结果待核对");
    this.pending = undefined;
  }
  start(file: File, policyId: string, progress: (n: number) => void, existing?: PendingUpload) {
    return this.run(() => this.upload(file, policyId, progress, existing));
  }
  private async upload(
    file: File,
    policyId: string,
    progress: (n: number) => void,
    existing?: PendingUpload,
  ) {
    if (this.pending) throw new Error("请先核对原操作");
    const { sha256, parts } = await fileHashes(file, this.check);
    const declaration = {
      purpose: "platform-file-upload",
      mode: "MULTIPART",
      filename: file.name,
      size: file.size,
      contentType: file.type,
      policyId,
      sha256,
    };
    if (
      existing &&
      (existing.purpose !== declaration.purpose ||
        existing.size !== file.size ||
        existing.contentType !== file.type ||
        existing.sha256 !== sha256 ||
        existing.policyId !== policyId)
    )
      throw new Error("请重新选择原文件，并保持相同用途与策略");
    const id = existing?.uploadId ?? (await this.write(path, declaration)).uploadId;
    const signal = this.controller.signal;
    const verify = async () => {
      this.check();
      const row = (await MultipartStatusAPI(id, signal)).data;
      this.check();
      if (row.uploadId !== id || row.state !== "CREATED")
        throw new Error("会话状态已变化，请核对原单");
      return verifiedParts(row, declaration, parts);
    };
    const done = await verify();
    let received = parts.reduce((n, p) => n + (done.has(p.partNo) ? p.size : 0), 0);
    progress(received);
    const queue = parts.filter((p) => !done.has(p.partNo));
    const worker = async () => {
      for (let part = queue.shift(); part; part = queue.shift()) {
        this.check();
        const { partNo, size, sha256 } = part;
        const start = (partNo - 1) * step;
        const slice = file.slice(start, start + size, file.type);
        for (let attempt = 0; ; attempt++) {
          this.check();
          try {
            const uploaded = await request.put<UploadPart>(
              "/files/v1/uploads/" + segment(id) + "/parts/" + partNo,
              slice,
              {
                signal,
                timeout: 120000,
                headers: { "Content-Type": file.type, "In-File-Sha256": sha256 },
                async __fileRetryCheck() {
                  if ((await verify()).has(partNo)) throw new Error("此分片已收，请核对原单");
                },
              },
            );
            this.check();
            if (!same(part, uploaded.data)) throw new Error("分片回执不符");
            break;
          } catch (error) {
            this.check();
            if (!isApiError(error) || !["network", "timeout"].includes(error.kind)) throw error;
            if ((await verify()).has(partNo)) break;
            if (attempt >= 2) throw error;
          }
        }
        received += size;
        progress(received);
      }
    };
    // 断网耗尽重试时停止派发，让另一条在途请求正常交还许可，避免误伤已成功的分片。
    const drain = async () => {
      try {
        await worker();
      } catch (error) {
        queue.length = 0;
        if (!isApiError(error) || !["network", "timeout"].includes(error.kind)) this.pause();
        throw error;
      }
    };
    const results = await Promise.allSettled([drain(), drain()]);
    const failed = results.find((v) => v.status === "rejected");
    if (failed) throw failed.reason;
    if ((await verify()).size !== parts.length) throw new Error("仍有未确认的分片，请重新核对");
    const completed = await this.write(
      path + "/" + segment(id) + "/complete",
      { sha256, parts },
      id,
    );
    if (completed.uploadId !== id || completed.state !== "BOUND" || !completed.fileId)
      throw new Error("正在校验，请刷新会话确认");
    return completed;
  }
}
