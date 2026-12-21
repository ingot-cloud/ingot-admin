import { describe, expect, it } from "vitest";
import { ExportTaskStatus } from "@ingot/admin-common";
import { importResultError } from "./workbookResult";

describe("工作簿导入结果", () => {
  it("区分实际零行、部分成功与缺失统计", () => {
    const status = ExportTaskStatus.SUCCEEDED;
    for (const successCount of [0, 51]) {
      expect(importResultError({ status, successCount, failCount: 1 })).toBeUndefined();
    }
    expect(importResultError({ status })).toContain("尚未确认");
    expect(importResultError({ status, successCount: 0, failCount: -1 })).toContain("尚未确认");
  });

  it("失败和过期不可展示部分计数或误当成成功", () => {
    const counts = { successCount: 51, failCount: 0 };
    const status = ExportTaskStatus.FAILED;
    expect(importResultError({ ...counts, status, failureCode: "PROCESS_FAILED" })).toContain(
      "导入失败",
    );
    expect(importResultError({ ...counts, status, failureCode: "IDENTITY_INVALID" })).toContain(
      "权限",
    );
    expect(importResultError({ ...counts, status: ExportTaskStatus.EXPIRED })).toContain("已过期");
  });
});
