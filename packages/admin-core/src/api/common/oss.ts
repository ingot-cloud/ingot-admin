import { Confirm, Message } from "@/utils/message";
import { getAdminQueryClient } from "@/query/client";
import { isApiError } from "@ingot/http-client";
import { fileWriteDeclined } from "@/files/preExecution";
import { guard, sessionKey } from "@/files/transport";
import { FileFormSave, ImageUpload, UploadRejected, UploadStatusAPI } from "./files";
import { isFileRef, isIconName } from "@/files/reference";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const BUSINESS_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

export const ImagePurpose = {
  PLATFORM_MEMBER_CREATE: "platform-member-avatar-create",
  PLATFORM_MEMBER_UPDATE: "platform-member-avatar-update",
  TENANT_MEMBER_CREATE: "tenant-member-avatar-create",
  TENANT_MEMBER_REJOIN: "tenant-member-avatar-rejoin",
  TENANT_MEMBER_UPDATE: "tenant-member-avatar-update",
  PLATFORM_TENANT_CREATE: "platform-tenant-logo-create",
  PLATFORM_TENANT_UPDATE: "platform-tenant-logo-update",
  TENANT_SETTINGS_UPDATE: "tenant-logo-update",
  APPLICATION_CREATE: "application-icon-create",
  APPLICATION_UPDATE: "application-icon-update",
  APP_USER_CREATE: "app-user-avatar-create",
  APP_USER_UPDATE: "app-user-avatar-update",
} as const;

type ImagePurposeCode = (typeof ImagePurpose)[keyof typeof ImagePurpose];
type ImageField = "avatar" | "icon";

const isLocalImage = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("data:");

export function localImagePreview(file: File): Promise<string> {
  if (
    !file.size ||
    file.size > MAX_IMAGE_BYTES ||
    !BUSINESS_IMAGE_ACCEPT.split(",").includes(file.type)
  ) {
    return Promise.reject(new Error("请选择 5 MiB 以内的 JPEG、PNG 或 WebP 图片"));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("暂时无法读取图片"));
    };
    reader.onerror = () => reject(new Error("暂时无法读取图片"));
    reader.readAsDataURL(file);
  });
}

export function withoutLocalImage<T extends object>(input: T, field: ImageField): T {
  const copy = { ...input };
  Reflect.deleteProperty(copy, field);
  Reflect.deleteProperty(copy, field + "UploadId");
  return copy;
}

async function stageImageField<T extends object>(
  input: T,
  field: ImageField,
  purpose: ImagePurposeCode,
  targetId: string | undefined,
  attempt: Attempt,
): Promise<T> {
  const source: unknown = Reflect.get(input, field);
  const copy = withoutLocalImage(input, field);
  if (Object.prototype.hasOwnProperty.call(input, field + "UploadId"))
    throw new Error("不允许直接提交上传凭证");
  if (source === undefined || isFileRef(source)) return copy;
  if (source === null) return purpose.endsWith("-create") ? copy : { ...copy, [field]: null };
  if (field === "icon" && isIconName(source)) return { ...copy, icon: source };
  if (!isLocalImage(source)) throw new Error("图片字段无效");
  const header = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(source);
  if (!header) throw new Error("图片预览格式无效");
  let result;
  if (attempt.upload) {
    // 再次点击保存只允许按原号核对和续办未发出的步骤。
    result = await attempt.upload.resume();
  } else {
    const bytes = Uint8Array.from(atob(source.slice(header[0].length)), (c) => c.charCodeAt(0));
    const file = new File([bytes], "image." + header[1].slice(6), { type: header[1] });
    if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error("图片大小无效");
    attempt.upload = new ImageUpload();
    result = await attempt.upload.start(file, purpose, targetId);
  }
  if (result.state !== "READY" || !(Date.parse(result.expiresAt) > Date.now()))
    throw new Error("上传凭证无效");
  return { ...copy, [field + "UploadId"]: result.uploadId };
}

/** 来源已确认提交，但原始响应丢失。页面须重新读取，不能用草稿继续提交后续操作。 */
export class ImageSaveConfirmed extends Error {}

/** 一次表单意图的恢复信息只由持有它的页面使用。 */
interface Attempt {
  session: string;
  intent: string;
  upload?: ImageUpload;
  business?: FileFormSave<unknown>;
  source: "member" | "iam";
  creating: boolean;
  saving: boolean;
}

export class ImageFormNotice extends Error {}

function definitive(error: unknown): boolean {
  return (
    isApiError(error) &&
    !["FileStateConflict", "IdempotencyConflict", "S0500"].includes(error.code ?? "") &&
    ![408, 409, 429].includes(error.status ?? 0) &&
    (error.status ?? 200) < 500 &&
    (error.kind === "business" || error.kind === "http")
  );
}

function notice(note: string): never {
  Message.warning(note);
  throw new ImageFormNotice(note);
}

export class ImageSaveForm {
  private active?: Attempt;

  /** 关闭或重新打开表单时使旧回调失效，不推断后台是否已提交。 */
  reset() {
    this.active = undefined;
  }

  private check(attempt: Attempt) {
    guard(attempt.session);
    if (this.active !== attempt) throw new ImageFormNotice("原表单已关闭");
  }

  async run<T extends object, R>(
    input: T,
    field: ImageField,
    purpose: ImagePurposeCode,
    targetId: string | undefined,
    save: (body: T, requestId: string) => Promise<R>,
    whole: object,
  ): Promise<R> {
    const session = sessionKey();
    if (this.active && this.active.session !== session) {
      this.reset();
      return notice("身份已切换，请重新打开表单");
    }
    if (this.active?.saving) throw new ImageFormNotice("正在保存，请勿重复提交");
    const intent = JSON.stringify([purpose, targetId, field, whole]);
    const attempt: Attempt = this.active ?? {
      intent,
      session,
      saving: false,
      source: purpose.startsWith("app-user-") ? "member" : "iam",
      creating: purpose.endsWith("-create"),
    };
    this.active = attempt;
    attempt.saving = true;
    try {
      if (attempt.business) return await this.lookup(attempt, intent !== attempt.intent);
      if (intent !== attempt.intent) {
        // 还没交给业务服务。新草稿不会继承原图，也不自动开始新的写入。
        const previous = attempt.upload;
        if (previous) {
          const confirmed = await Confirm.warning(
            "草稿已变化。核对并取消原图片上传？本次不会提交新草稿。",
          ).then(
            () => true,
            () => false,
          );
          this.check(attempt);
          if (!confirmed) throw new ImageFormNotice("保留原上传");
          try {
            const prior = await previous.reconcile();
            this.check(attempt);
            if (!["CANCELLED", "EXPIRED", "FAILED"].includes(prior.state)) await previous.cancel();
          } catch (error) {
            this.check(attempt);
            if (fileWriteDeclined(error)) return notice("已保留原上传，本次未提交新草稿");
            if (!(error instanceof UploadRejected || (isApiError(error) && error.status === 410)))
              return notice("原图片尚未确认取消，请稍后再次核对");
          }
        }
        this.check(attempt);
        this.reset();
        return notice("草稿已变化，已结束原上传，请确认后重新保存");
      }
      let body: T;
      const recovering = Boolean(attempt.upload);
      try {
        body = await stageImageField(input, field, purpose, targetId, attempt);
      } catch (error) {
        this.check(attempt);
        if (!recovering && !attempt.upload?.uploadId && fileWriteDeclined(error, true)) {
          this.reset();
          return notice("已取消上传，未创建上传单。可重新选择图片或保存");
        }
        if (attempt.upload?.uploadId && fileWriteDeclined(error))
          return notice("已暂停图片上传，再次保存将核对并续办原单");
        if (
          !attempt.upload ||
          error instanceof UploadRejected ||
          (isApiError(error) && error.status === 410) ||
          (!recovering && definitive(error))
        ) {
          this.reset();
          throw error;
        }
        return notice("上传结果待核对，再次保存将核对原单并续办未发出的步骤");
      }
      this.check(attempt);
      if (JSON.stringify([purpose, targetId, field, whole]) !== intent)
        return notice("草稿已变化，请核对后重新保存");
      const business = new FileFormSave<R>();
      attempt.business = business;
      try {
        const result = await business.submitBody((id) => {
          this.check(attempt);
          return save(body, id);
        });
        await this.finish(attempt);
        return result;
      } catch (error) {
        this.check(attempt);
        if (definitive(error)) {
          this.reset();
          throw error;
        }
        return await this.lookup(attempt);
      }
    } finally {
      attempt.saving = false;
    }
  }

  /** 来源已经确认成功。短暂等待引用投递，不将 File 查询失败转换为业务失败。 */
  private async finish(attempt: Attempt) {
    this.check(attempt);
    const id = attempt.upload?.uploadId;
    if (id) {
      const controller = new AbortController();
      const { signal } = controller;
      const timeout = setTimeout(() => controller.abort(), 1800);
      const expired = new Promise<undefined>((resolve) =>
        signal.addEventListener("abort", () => resolve(undefined), { once: true }),
      );
      const probe = () =>
        Promise.race([
          UploadStatusAPI(id, signal, true).then(
            (r) => r.data,
            () => undefined,
          ),
          expired,
        ]);
      try {
        const current = await probe();
        if (current?.uploadId === id && current.state === "READY") {
          await Promise.race([new Promise((resolve) => setTimeout(resolve, 1000)), expired]);
          this.check(attempt);
          if (!signal.aborted) await probe();
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    this.check(attempt);
    this.reset();
  }

  private async lookup(attempt: Attempt, changed = false): Promise<never> {
    const operation = attempt.business!;
    for (let i = 0; i < 5; i++) {
      if (i) await new Promise((resolve) => setTimeout(resolve, 2000));
      this.check(attempt);
      const current = await operation.reconcile(attempt.source).catch(() => undefined);
      this.check(attempt);
      if (!current || current.requestId !== operation.requestId) break;
      if (current.state === "PENDING") continue;
      if (current.state === "COMMITTED") {
        await this.finish(attempt);
        void getAdminQueryClient().invalidateQueries({ refetchType: "active" });
        const note = attempt.creating
          ? "原申请已保存，请核对列表。如未收到一次性密码，请通过重置流程获取"
          : "原申请已保存，正在刷新数据";
        const message = changed ? note + "。本次草稿的修改没有提交。" : note;
        Message.warning(message);
        throw new ImageSaveConfirmed(message);
      }
      if (current.state === "FAILED") {
        this.reset();
        return notice("原申请保存失败，请核对后重新提交");
      }
    }
    return notice("结果待核对，再次保存将只查询原单 " + operation.requestId);
  }
}

export function saveImageField<T extends object, R>(
  input: T,
  field: ImageField,
  purpose: ImagePurposeCode,
  targetId: string | undefined,
  save: (body: T, requestId: string) => Promise<R>,
  form = new ImageSaveForm(),
  whole: object = input,
): Promise<R> {
  return form.run(input, field, purpose, targetId, save, whole);
}
