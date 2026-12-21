import { isApiError } from "@ingot/http-client";

/** 用户主动关闭验码框。组件卸载、失去身份及请求超时不产生此标记。 */
export class ChallengeDismissed extends Error {}

/** 只识别挑战拦截器确认的本地取消，不能根据普通取消或错误文案释放操作号。 */
export function fileWriteDeclined(error: unknown, creation = false): boolean {
  return (
    isApiError(error) &&
    error.kind === "cancelled" &&
    error.code === (creation ? "UploadCreationDeclined" : "FileWriteDeclined")
  );
}
