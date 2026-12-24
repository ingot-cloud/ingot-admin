import { expect, test, type Page } from "@playwright/test";
import { session } from "./file-fixture.js";

const filePage = {
  retention: {
    enabled: true,
    readDays: 30,
    operationDays: 180,
    criticalDays: 365,
    archiveDays: 120,
  },
  items: [
    {
      id: "a1",
      action: "UPDATE_POLICY",
      actorLabel: "101",
      requestId: "policy-change",
      occurredAt: "2026-12-22T01:00:00Z",
      result: "COMMITTED",
      targetId: "APPLICATION_ICON",
      changes: {
        before: { version: 1, maxBytes: 5242880 },
        after: { version: 2, maxBytes: 2097152 },
      },
    },
  ],
};

async function openAudit(
  page: Page,
  policy: boolean,
  mode: "OFF" | "LOCAL" | "CENTRAL" | "DOWN" | "SESSION" | "DENIED" = "LOCAL",
) {
  const reads: URL[] = [];
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    reads.push(url);
    if (url.pathname === "/api/bff/v1/audits/capabilities") {
      if (mode === "SESSION") {
        mode = "CENTRAL";
        return route.fulfill({
          status: 503,
          json: { code: "temporarily_unavailable", message: "Session authority is unavailable" },
        });
      }
      if (mode === "DENIED")
        return route.fulfill({ status: 403, json: { code: "ActionDenied", message: "无权限" } });
      if (mode === "DOWN")
        return route.fulfill({
          status: 503,
          json: { code: "AuditUnavailable", message: "不可用" },
        });
      return route.fulfill({
        json: {
          code: "S0200",
          message: "",
          data: {
            mode,
            enabled: mode !== "OFF",
            sources: mode === "OFF" ? [] : ["IAM", "FILE"],
            supportsAllSources: mode === "CENTRAL",
          },
        },
      });
    }
    if (url.pathname === "/api/bff/v1/audits" && url.searchParams.get("source") === "ALL") {
      return route.fulfill({
        json: {
          code: "S0200",
          message: "",
          data: {
            items: [
              {
                source: "FILE",
                id: "f1",
                occurredAt: "2026-12-01T11:00:00Z",
                actor: "文件管理员",
                action: "UPLOAD",
                target: "audit-row",
                result: "COMMITTED",
              },
            ],
          },
        },
      });
    }
    const data =
      url.pathname === "/api/bff/v1/audits" && url.searchParams.get("source") === "FILE"
        ? filePage
        : {
            retention: { enabled: true, onlineDays: 0, archiveDays: 180 },
            items: [],
            hasMore: false,
            references: {},
          };
    await route.fulfill({ json: { code: "S0200", message: "", data } });
  });
  const path = "/platform/authorization-audit";
  const actions = ["iam-platform:authorization-audit:read", "iam-platform:file-audit:read"];
  if (policy) actions.push("iam-platform:file-policy:read");
  await session(page, path, "platform.iam.authorization.audit", "平台操作审计", actions);
  await page.goto(path);
  return reads;
}

test("按授权切换审计来源，使用后端期限和策略差异", async ({ page }) => {
  const reads = await openAudit(page, true);
  await expect(page.locator(".in-biz-tabs").getByText("全部", { exact: true })).toHaveCount(0);
  await expect(page.getByText("在线永久保留")).toBeVisible();
  const requests = () =>
    reads.filter(
      (u) => u.pathname === "/api/bff/v1/audits" && u.searchParams.get("source") === "FILE",
    );
  expect(requests()).toHaveLength(0);
  await page.locator(".in-biz-tabs").getByText("文件中心", { exact: true }).click();
  await expect(page.getByText(/预览与下载授权 30 天/)).toContainText("归档后再保留 120 天");
  expect(requests()).toHaveLength(1);
  await page.getByText("APPLICATION_ICON · 查看变更").click();
  await expect(page.getByText("5 MiB → 2 MiB")).toBeVisible();
  await page.locator(".in-biz-tabs").getByText("平台治理", { exact: true }).click();
  await expect(page.getByText("在线永久保留")).toBeVisible();
});

test("没有模板读取权限时不展示策略差异", async ({ page }) => {
  await openAudit(page, false);
  await page.locator(".in-biz-tabs").getByText("文件中心", { exact: true }).click();
  await expect(page.getByText("调整模板", { exact: true })).toBeVisible();
  await expect(page.getByText(/查看变更|APPLICATION_ICON/)).toHaveCount(0);
  await expect(page.getByText("5 MiB → 2 MiB")).toHaveCount(0);
});

test("关闭审计时展示说明且不读取列表", async ({ page }) => {
  const reads = await openAudit(page, true, "OFF");
  await expect(page.getByText("当前系统未启用操作审计")).toBeVisible();
  expect(reads.filter((u) => u.pathname === "/api/bff/v1/audits")).toHaveLength(0);
});

test("集中审计允许合并两个已授权来源", async ({ page }) => {
  const reads = await openAudit(page, true, "CENTRAL");
  await page.locator(".in-biz-tabs").getByText("全部", { exact: true }).click();
  await expect(page.getByText("文件管理员", { exact: true })).toBeVisible();
  expect(reads.filter((u) => u.searchParams.get("source") === "ALL")).toHaveLength(1);
});

for (const { dark, ...viewport } of [
  { width: 1440, height: 900, dark: false },
  { width: 768, height: 580, dark: true },
]) {
  test(`审计不可用时居中提示重试（${dark ? "窄屏深色" : "桌面浅色"}）`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openAudit(page, true, "DOWN");
    await expect(page.locator(".in-global-loading")).toBeHidden();
    await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
    await expect(page.getByText("审计服务暂时不可用")).toBeVisible();
    await expect(page.getByText("不可用", { exact: true })).toHaveCount(0);
    const area = page.locator(".audit-feedback");
    const content = area.locator(".audit-feedback__content");
    await expect(content).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "重试" }).click({ trial: true });
    const bounds = (await area.boundingBox())!;
    const box = (await content.boundingBox())!;
    expect(Math.abs(bounds.x + bounds.width / 2 - box.x - box.width / 2)).toBeLessThan(2);
    expect(Math.abs(bounds.y + bounds.height / 2 - box.y - box.height / 2)).toBeLessThan(2);
  });
}

test("会话校验不可用时单独提示，点击重试恢复查询", async ({ page }) => {
  const reads = await openAudit(page, true, "SESSION");
  await expect(page.getByText("暂时无法验证登录状态")).toBeVisible();
  await expect(page.getByText("Session authority is unavailable")).toHaveCount(0);
  await expect(page.getByText("审计服务暂时不可用")).toHaveCount(0);
  expect(reads.filter((u) => u.pathname === "/api/bff/v1/audits")).toHaveLength(0);
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route(/\/api\/bff\/v1\/audits\/capabilities\?/, async (route) => {
    await pending;
    await route.fallback();
  });
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.locator(".audit-feedback")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByText("暂时无法验证登录状态")).toBeVisible();
  resume();
  await expect(page.getByText("在线永久保留")).toBeVisible();
  expect(reads.filter((u) => u.pathname === "/api/bff/v1/audits/capabilities")).toHaveLength(2);
});

test("审计能力被拒绝时显示权限提示且不重试", async ({ page }) => {
  const reads = await openAudit(page, true, "DENIED");
  await expect(page.getByText("没有查看当前域授权审计的权限")).toBeVisible();
  await expect(page.getByRole("button", { name: "重试" })).toHaveCount(0);
  expect(reads.filter((u) => u.pathname === "/api/bff/v1/audits")).toHaveLength(0);
});
