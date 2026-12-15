import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { validPhoneSearch } from "./phoneSearch";

const source = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "IndexPage.vue"),
  "utf8",
);

describe("member user IndexPage", () => {
  it("仅允许完整手机号、四位尾号或清空条件", () => {
    expect(source).toContain("validPhoneSearch(phone)");
    for (const value of [undefined, "", "0012", "13800000012"]) {
      expect(validPhoneSearch(value)).toBe(true);
    }
    for (const value of ["12", "12345", "0000000012", "12a4", "138000000120"]) {
      expect(validPhoneSearch(value)).toBe(false);
    }
  });

  it("使用 contained 列表契约并接入表格工具", () => {
    expect(source).toContain('mode="contained"');
    expect(source).toContain('surface="workspace"');
    expect(source).toContain("in-page-header");
    expect(source).toContain("in-table-column-setting");
    expect(source).toContain("applyColumnSelection");
    expect(source).toContain("in-table-actions");
    expect(source).toContain("MEMBER_USER_TABLE_ID");
    expect(source).toContain('density="compact"');
    expect(source).toContain("in-avatar");
    expect(source).toContain("in-account-status-tag");
    expect(source).toContain('placeholder="搜索姓名"');
    expect(source).not.toContain("in-filter-item");
    expect(source).not.toContain("in-with-label");
    expect(source).not.toContain("@refresh");
    expect(source).not.toContain("#toolbar");
    expect(source).not.toContain("account-status-edit-button");
  });
});
