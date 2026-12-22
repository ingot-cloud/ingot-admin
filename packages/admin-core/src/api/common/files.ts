import { isApiError, type R } from "@ingot/http-client";
import { fileWriteDeclined } from "@/files/preExecution";
export { fileWriteDeclined } from "@/files/preExecution";
import { request } from "@/net";
import type { ThumbnailDispatch } from "@/files/thumbnailSlot";
import type { ImagePurpose } from "./businessImage";
import {
  binary,
  FILE_PREFIX,
  guard,
  segment,
  sessionKey,
  type FileTarget,
} from "@/files/transport";

export interface FileRef {
  refId: string;
  version: string;
}
export type FileSize = "SMALL" | "MEDIUM" | "LARGE";
export type FilePurpose =
  | (typeof ImagePurpose)[keyof typeof ImagePurpose]
  | "app-self-avatar-update"
  | "platform-file-upload";
export interface FileUpload {
  uploadId: string;
  purpose: FilePurpose;
  mode: "SINGLE";
  state:
    "CREATED" | "RECEIVED" | "VALIDATING" | "READY" | "BOUND" | "FAILED" | "CANCELLED" | "EXPIRED";
  expiresAt: string;
  maxBytes: number;
  receivedBytes: number;
  declaredBytes?: number;
  declaredSha256?: string;
  fileId?: string;
  failureCode?: string;
}
export interface FileOperation<T> {
  requestId: string;
  state: "PENDING" | "COMMITTED" | "FAILED";
  result?: T;
  errorCode?: string;
}
export interface UploadInput {
  policyId?: string;
  purpose: FilePurpose;
  targetId?: string;
  filename: string;
  contentType: string;
  size: number;
  sha256?: string;
}
interface Received {
  uploadId: string;
  size: number;
  sha256: string;
  state: "RECEIVED";
}
const uploads = FILE_PREFIX + "/uploads";
const uploadOwners = new WeakMap<FileUpload, string>();
const write = (requestId: string, signal?: AbortSignal) => ({
  signal,
  headers: { "Idempotency-Key": requestId },
});
export function CreateUploadAPI(
  body: UploadInput,
  id: string,
  signal?: AbortSignal,
): Promise<R<FileUpload>> {
  return request.post(uploads, body, write(id, signal));
}
export function UploadStatusAPI(
  id: string,
  signal?: AbortSignal,
  silent = false,
): Promise<R<FileUpload>> {
  return request.get(
    uploads + "/" + segment(id),
    undefined,
    silent ? { signal, feedback: "silent" } : { signal },
  );
}
export function CompleteUploadAPI(
  uploadId: string,
  id: string,
  sha256: string,
  signal?: AbortSignal,
): Promise<R<FileUpload>> {
  return request.post(
    uploads + "/" + segment(uploadId) + "/complete",
    { sha256 },
    write(id, signal),
  );
}
export function CancelUploadAPI(
  uploadId: string,
  id: string,
  signal?: AbortSignal,
): Promise<R<Pick<FileUpload, "state" | "uploadId">>> {
  return request.delete(uploads + "/" + segment(uploadId), undefined, write(id, signal));
}
export function FileOperationAPI<T>(
  id: string,
  signal?: AbortSignal,
): Promise<R<FileOperation<T>>> {
  return request.get(FILE_PREFIX + "/operations/" + segment(id), undefined, { signal });
}
export function BusinessFileOperationAPI(
  source: "iam" | "member",
  id: string,
  signal?: AbortSignal,
): Promise<R<FileOperation<{ id: string; version?: string }>>> {
  const path = source === "iam" ? "/api/iam/v1" : "/api/member/v1";
  return request.get(path + "/file-operations/" + segment(id), undefined, { signal });
}
export function PutUploadAPI(
  uploadId: string,
  file: File,
  hash: string,
  signal?: AbortSignal,
  progress?: (bytes: number) => void,
): Promise<R<Received>> {
  const identity = sessionKey();
  return request.put("/files/v1/uploads/" + segment(uploadId), file, {
    async __fileRetryCheck() {
      guard(identity, signal);
      const status = (await UploadStatusAPI(uploadId, signal, true)).data;
      guard(identity, signal);
      if (
        status.uploadId !== uploadId ||
        status.state !== "CREATED" ||
        status.receivedBytes !== 0 ||
        status.declaredBytes !== file.size ||
        status.declaredSha256 !== hash ||
        !(Date.parse(status.expiresAt) > Date.now())
      )
        throw new Error("上传声明或状态已变化，请核对原单");
    },
    signal,
    timeout: 120000,
    headers: { "In-File-Sha256": hash, "Content-Type": file.type },
    onUploadProgress: (e) => progress?.(e.loaded),
  });
}
export function BatchThumbnailsAPI(
  refIds: string[],
  size: FileSize,
  signal?: AbortSignal,
  attempt?: (challenge: boolean) => void,
  dispatch?: ThumbnailDispatch,
): Promise<R<Blob>> {
  attempt?.(false);
  return binary(FILE_PREFIX + "/thumbnails/batch", {
    data: { refIds, size },
    signal,
    attempt,
    dispatch,
  });
}
export function PreviewFileAPI(
  ref: FileRef,
  size?: FileSize,
  signal?: AbortSignal,
): Promise<R<Blob>> {
  return binary(
    FILE_PREFIX + "/references/" + segment(ref.refId) + "/preview" + (size ? "?size=" + size : ""),
    { signal },
  );
}
export function DownloadFileAPI(
  ref: FileRef,
  options: { target?: FileTarget; signal?: AbortSignal; range?: string; head?: boolean } = {},
): Promise<R<Blob>> {
  return binary(FILE_PREFIX + "/references/" + segment(ref.refId) + "/download", options);
}

/** 原上传已经确定失败或过期。 */
export class UploadRejected extends Error {}

/** 按表单实例持有，一次保存共用同一意图。异常时保留操作号供原单核对。 */
export class ImageUpload {
  readonly createId = crypto.randomUUID();
  readonly completeId = crypto.randomUUID();
  private operation?: Promise<FileUpload>;
  private selection?: { file: File; purpose: FilePurpose; targetId?: string };
  private readonly controller = new AbortController();
  private readonly key = sessionKey();
  uploadId?: string;
  private readonly cancelId = crypto.randomUUID();
  private phase: "initial" | "create" | "put" | "complete" | "cancel" = "initial";
  private hash?: string;
  private retryAt?: number;
  // 可信 412 证明仅对应当前步骤，重新发送之前必须消耗。
  private declined?: "put" | "complete";

  constructor(private readonly policyId?: string) {}
  private recovery?: Promise<FileUpload>;
  private pending = false;
  private cancellation?: Promise<void>;

  /** 显式核对未知结果。只读查单，绝不重放创建、传输、确认或业务提交。 */
  async reconcile(): Promise<FileUpload> {
    guard(this.key);
    if (this.phase === "initial" || !this.selection) throw new Error("尚未发起上传");
    const phase = this.phase;
    const requestId =
      phase === "create" ? this.createId : phase === "cancel" ? this.cancelId : this.completeId;
    if (phase !== "put" && phase !== this.declined) {
      const op = (await FileOperationAPI<{ uploadId: string }>(requestId)).data;
      guard(this.key);
      if (op.requestId === requestId && op.state === "FAILED")
        throw new UploadRejected("原上传已失败，请重新选择图片");
      if (op.requestId !== requestId || op.state !== "COMMITTED" || !op.result?.uploadId)
        throw new Error(op.state === "FAILED" ? "文件操作失败" : "文件操作尚未确认，请稍后核对");
      if (this.uploadId && op.result.uploadId !== this.uploadId) throw new Error("上传操作不匹配");
      this.uploadId = op.result.uploadId;
    }
    if (!this.uploadId) throw new Error("上传会话尚未确认");
    const status = (await UploadStatusAPI(this.uploadId)).data;
    guard(this.key);
    if (status.uploadId !== this.uploadId || status.purpose !== this.selection.purpose)
      throw new Error("上传会话不匹配");
    uploadOwners.set(status, this.key);
    return status;
  }

  /** 用户确认续办时只发尚未发起的步骤。PUT 未确认时保持原单。 */
  resume(): Promise<FileUpload> {
    guard(this.key, this.controller.signal);
    if (this.phase === "cancel")
      return this.reconcile().then((status) => {
        if (status.state === "CANCELLED") throw new UploadRejected("原上传已取消");
        throw new Error("请先核对原单取消结果");
      });
    if (this.pending && this.operation) return this.operation;
    this.recovery ??= this.continueUpload().finally(() => {
      this.recovery = undefined;
    });
    this.operation = this.recovery;
    return this.recovery;
  }

  private async continueUpload(): Promise<FileUpload> {
    if (this.retryAt && Date.now() < this.retryAt) throw new Error("上传繁忙，请稍后核对并继续");
    const status = await this.reconcile();
    guard(this.key, this.controller.signal);
    if (!this.selection || !this.hash) throw new Error("缺少原始上传声明");
    const { file, purpose } = this.selection;
    if (["FAILED", "EXPIRED", "CANCELLED"].includes(status.state))
      throw new UploadRejected("原上传已失效，请重新选择图片");
    if (this.declined) {
      if (
        status.declaredBytes !== file.size ||
        status.declaredSha256 !== this.hash ||
        !(Date.parse(status.expiresAt) > Date.now())
      )
        throw new Error("上传声明或有效期已变化，请核对原单");
      if (this.declined === "put" && status.state === "CREATED" && status.receivedBytes === 0)
        return this.transmit(file, purpose, this.hash);
      if (
        this.declined === "complete" &&
        status.state === "RECEIVED" &&
        status.receivedBytes === file.size
      )
        return this.complete(purpose, this.hash);
      throw new Error("原上传状态已变化，请核对原单");
    }
    if (status.state === "READY" || status.state === "BOUND") return this.ready(status, purpose);
    if (
      (this.phase === "create" || (this.phase === "put" && this.retryAt !== undefined)) &&
      status.state === "CREATED" &&
      status.receivedBytes === 0 &&
      Date.parse(status.expiresAt) > Date.now()
    )
      return this.transmit(file, purpose, this.hash);
    if (
      (this.phase === "put" || this.phase === "create") &&
      status.state === "RECEIVED" &&
      status.receivedBytes === file.size
    )
      return this.complete(purpose, this.hash);
    throw new Error("当前上传状态不可续办，请核对原操作");
  }

  start(
    file: File,
    purpose: FilePurpose,
    targetId?: string,
    progress?: (bytes: number) => void,
  ): Promise<FileUpload> {
    guard(this.key, this.controller.signal);
    const prior = this.selection;
    if (prior && (file !== prior.file || purpose !== prior.purpose || targetId !== prior.targetId))
      throw new Error("不同图片或用途需要独立的上传操作");
    this.selection = { file, purpose, targetId };
    if (!this.operation) {
      this.pending = true;
      this.operation = this.run(file, purpose, targetId, progress).finally(() => {
        this.pending = false;
      });
    }
    return this.operation;
  }
  /** 仅显示确定被拦截步骤的主动取消入口。 */
  get paused(): boolean {
    return this.declined !== undefined && this.phase === this.declined;
  }

  async cancel(): Promise<void> {
    guard(this.key);
    if (this.pending || this.recovery) this.controller.abort();
    if (!this.uploadId && this.phase === "create") await this.reconcile();
    if (this.uploadId) {
      const previous = this.phase;
      this.phase = "cancel";
      this.cancellation ??= CancelUploadAPI(this.uploadId, this.cancelId)
        .then(({ data }) => {
          guard(this.key);
          if (data.uploadId !== this.uploadId || data.state !== "CANCELLED")
            throw new Error("原单取消结果不匹配");
        })
        .catch((error: unknown) => {
          if (fileWriteDeclined(error)) {
            this.phase = previous;
            this.cancellation = undefined;
          }
          throw error;
        });
      await this.cancellation;
    }
  }

  private async run(
    file: File,
    purpose: FilePurpose,
    targetId?: string,
    progress?: (bytes: number) => void,
  ): Promise<FileUpload> {
    const { signal } = this.controller;
    guard(this.key, signal);
    const platform = purpose === "platform-file-upload";
    const document =
      platform &&
      [
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ].includes(file.type);
    if (
      !file.size ||
      file.size > (document ? 64 : 5) * 1024 * 1024 ||
      (!document && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) ||
      (!platform && this.policyId) ||
      (platform && targetId)
    )
      throw new Error("不支持的文件类型、大小或用途");
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    guard(this.key, signal);
    const sha256 = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join(
      "",
    );
    this.hash = sha256;
    this.phase = "create";
    const initial = (
      await CreateUploadAPI(
        {
          filename: file.name,
          size: file.size,
          contentType: file.type,
          purpose,
          targetId,
          sha256,
          ...(this.policyId ? { policyId: this.policyId } : {}),
        },
        this.createId,
        signal,
      )
    ).data;
    guard(this.key, signal);
    if (initial.purpose !== purpose || initial.state !== "CREATED" || file.size > initial.maxBytes)
      throw new Error("上传声明不一致");
    this.uploadId = initial.uploadId;
    return this.transmit(file, purpose, sha256, progress);
  }

  private async transmit(
    file: File,
    purpose: FilePurpose,
    sha256: string,
    progress?: (bytes: number) => void,
  ) {
    const { signal } = this.controller;
    guard(this.key, signal);
    const id = this.uploadId!;
    this.phase = "put";
    this.declined = undefined;
    // 只有服务端在接收字节前明确拒绝才允许续传，每次发送都先消费上一次许可。
    this.retryAt = undefined;
    const receipt = (
      await PutUploadAPI(id, file, sha256, signal, progress).catch((error: unknown) => {
        if (fileWriteDeclined(error)) this.declined = "put";
        if (isApiError(error) && error.status === 429 && error.code === "FileThrottled") {
          const headers = error.response?.headers;
          const seconds = Number(headers?.["retry-after"] ?? headers?.["Retry-After"]);
          this.retryAt =
            Date.now() + (Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 2) * 1000;
        }
        throw error;
      })
    ).data;
    guard(this.key, signal);
    if (
      receipt.uploadId !== id ||
      receipt.size !== file.size ||
      receipt.sha256 !== sha256 ||
      receipt.state !== "RECEIVED"
    )
      throw new Error("上传结果不一致");
    return this.complete(purpose, sha256);
  }

  private async complete(purpose: FilePurpose, sha256: string) {
    const { signal } = this.controller;
    guard(this.key, signal);
    const id = this.uploadId!;
    this.phase = "complete";
    this.declined = undefined;
    let result = (
      await CompleteUploadAPI(id, this.completeId, sha256, signal).catch((error: unknown) => {
        if (fileWriteDeclined(error)) this.declined = "complete";
        throw error;
      })
    ).data;
    for (let n = 0; result.state === "VALIDATING" && n < 10; n++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      guard(this.key, signal);
      result = (await UploadStatusAPI(id, signal)).data;
    }
    guard(this.key, signal);
    return this.ready(result, purpose);
  }

  private ready(result: FileUpload, purpose: FilePurpose) {
    if (
      result.uploadId !== this.uploadId ||
      result.purpose !== purpose ||
      (purpose === "platform-file-upload"
        ? result.state !== "BOUND" || !result.fileId
        : result.state !== "READY") ||
      !Number.isFinite(Date.parse(result.expiresAt)) ||
      Date.parse(result.expiresAt) <= Date.now()
    )
      throw new Error("文件尚不可绑定");
    uploadOwners.set(result, this.key);
    return result;
  }
}

/** 同一表单的业务写入只提交一次。超时用 requestId 在来源查单，禁止自动重发。 */
export class FileFormSave<T> {
  readonly requestId = crypto.randomUUID();
  private readonly key = sessionKey();
  private operation?: Promise<T>;
  private submitted = false;

  /** 只在业务服务核对原始提交，不能把 File 上传结果当成业务成功。 */
  async reconcile(source: "iam" | "member") {
    guard(this.key);
    if (!this.submitted) throw new Error("业务表单尚未提交");
    const result = (await BusinessFileOperationAPI(source, this.requestId)).data;
    guard(this.key);
    if (result.requestId !== this.requestId) throw new Error("业务操作不匹配");
    return result;
  }

  /** 已经准备好完整正文的表单，包括保图、清空、无图创建和组合写入。 */
  submitBody(save: (requestId: string) => Promise<T>): Promise<T> {
    guard(this.key);
    this.operation ??= Promise.resolve().then(async () => {
      guard(this.key);
      this.submitted = true;
      const result = await save(this.requestId);
      guard(this.key);
      return result;
    });
    return this.operation;
  }

  submit(
    upload: Promise<FileUpload>,
    save: (uploadId: string, requestId: string) => Promise<T>,
  ): Promise<T> {
    guard(this.key);
    this.operation ??= upload.then(async (result) => {
      guard(this.key);
      const owner = uploadOwners.get(result);
      if (owner !== undefined && owner !== this.key) throw new Error("上传身份已改变");
      if (result.state !== "READY" || !(Date.parse(result.expiresAt) > Date.now()))
        throw new Error("上传凭证无效");
      this.submitted = true;
      const saved = await save(result.uploadId, this.requestId);
      guard(this.key);
      return saved;
    });
    return this.operation;
  }
}
