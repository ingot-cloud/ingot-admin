import { ExportTaskStatus, type MemberWorkbookTask } from "@ingot/admin-common";

type ImportResult = Pick<
  MemberWorkbookTask,
  "status" | "failureCode" | "successCount" | "failCount"
>;

/** 只有成功且带完整行数的任务可以展示导入结果和专用产物。 */
export function importResultError(task: ImportResult): string | undefined {
  if (task.status === ExportTaskStatus.EXPIRED) return "导入任务已过期，请先核对导入历史。";
  if (task.status === ExportTaskStatus.FAILED) {
    return task.failureCode === "IDENTITY_INVALID"
      ? "导入失败，请核对当前组织和导入权限。"
      : "导入失败，请核对导入历史和已写入的数据。";
  }
  if (
    task.status !== ExportTaskStatus.SUCCEEDED ||
    ![task.successCount, task.failCount].every(
      (n) => n !== undefined && Number.isSafeInteger(n) && n >= 0,
    )
  ) {
    return "导入结果尚未确认，请稍后在导入历史中查看。";
  }
}
