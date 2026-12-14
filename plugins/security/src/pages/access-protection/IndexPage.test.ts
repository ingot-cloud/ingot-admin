import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(dir, "IndexPage.vue"), "utf8");
const panels = [
  "components/EndpointGroupPanel.vue",
  "components/RateLimitRulePanel.vue",
  "components/IpListPanel.vue",
  "components/ChallengePolicyPanel.vue",
  "components/BlockEventPanel.vue",
  "components/HoneypotEventPanel.vue",
];

describe("security access-protection IndexPage", () => {
  it("使用 Settings 的 contained 模式和局部 Tab 懒挂载", () => {
    expect(source).toContain('mode="contained"');
    expect(source).toContain('surface="workspace"');
    expect(source).toContain("in-page-header");
    expect(source).toContain('description="维护访问规则、限流与登录失败防护策略。"');
    expect(source).toContain("in-biz-tabs-header");
    expect(source).toMatch(/<\/in-page-header>\s*<\/template>\s*<template #tabs>/);
    expect(source).toContain("visitedTabs");
    expect(source).not.toContain("@refresh");
  });

  it("各策略面板去掉 @refresh 并接入表格工具", () => {
    for (const panel of panels) {
      const panelSource = readFileSync(resolve(dir, panel), "utf8");
      expect(panelSource).not.toContain("@refresh");
      expect(panelSource).not.toContain("#toolbar");
      expect(panelSource).toContain('density="compact"');
      expect(panelSource).toContain("in-table-column-setting");
      expect(panelSource).toContain("applyColumnSelection");
      if (panel.endsWith("IpListPanel.vue")) {
        expect(panelSource).toContain("in-picker");
        expect(panelSource).not.toContain("in-filter-item");
      }
    }
  });
});
