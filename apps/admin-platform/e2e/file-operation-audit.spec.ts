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
      actorLabel: "无权查看的成员",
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
  fileOnly = false,
  memberRead = false,
) {
  const reads: URL[] = [];
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    reads.push(url);
    if (url.pathname.endsWith("/platform/members"))
      return route.fulfill({
        json: {
          code: "S0200",
          message: "",
          data: {
            items: [{ record: { id: "101", displayName: "文件管理员" } }],
            page: 1,
            pageSize: 20,
            total: "1",
          },
        },
      });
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
            sources: mode === "OFF" ? [] : fileOnly ? ["FILE"] : ["IAM", "FILE"],
            supportsAllSources: mode === "CENTRAL" && !fileOnly,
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
        ? fileOnly
          ? {
              ...filePage,
              nextCursor: url.searchParams.has("cursor") ? undefined : "next-file",
              items: [
                {
                  ...filePage.items[0],
                  actorLabel: memberRead ? "文件管理员" : "匿名用户",
                  actorId: memberRead ? "101" : undefined,
                  reason: "调整图标上传限制。".repeat(25),
                  requestId: "f16a0642-d14c-481a-955d-123456789abc",
                },
                { ...filePage.items[0], id: "a2", reason: "测试" },
              ],
            }
          : filePage
        : {
            retention: { enabled: true, onlineDays: 0, archiveDays: 180 },
            items: [],
            hasMore: false,
            references: {},
          };
    await route.fulfill({ json: { code: "S0200", message: "", data } });
  });
  const path = "/platform/authorization-audit";
  const actions = ["iam-platform:file-audit:read"];
  if (memberRead) actions.push("iam-platform:member:read");
  if (!fileOnly) actions.push("iam-platform:authorization-audit:read");
  if (policy) actions.push("iam-platform:file-policy:read");
  await session(page, path, "platform.iam.authorization.audit", "平台操作审计", actions);
  await page.goto(path);
  return reads;
}

test("只有文件审计权限时直接显示文件来源并按游标和每页条数查询", async ({ page }) => {
  const reads = await openAudit(page, false, "CENTRAL", true);
  await expect(page.getByText("匿名用户", { exact: true })).toBeVisible();
  await expect(page.locator(".in-biz-tabs")).toHaveCount(0);
  await expect(page.getByText("请选择操作者")).toHaveCount(0);
  await expect(page.getByText("无权查看的成员")).toBeVisible();
  const last = () => reads.filter((url) => url.pathname.endsWith("/audits")).pop()?.searchParams;
  await page.getByRole("button", { name: "下一页" }).click();
  await expect.poll(() => last()?.get("cursor")).toBe("next-file");
  await page.locator(".in-cursor-pager .el-select").click();
  await page.getByRole("option", { name: "50 条/页" }).click();
  await expect.poll(() => last()?.get("limit")).toBe("50");
  expect(last()?.has("cursor")).toBe(false);
  await expect(page.getByText("第 1 页")).toBeVisible();
  expect(
    reads
      .filter((url) => url.pathname.endsWith("/audits"))
      .every((url) => url.searchParams.get("source") === "FILE"),
  ).toBe(true);
});

test("长原因保持单行，悬停显示全文，操作号可完整复制", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 850 });
  await openAudit(page, true, "LOCAL", true);
  const rows = page.locator(".el-table__body .el-table__row");
  await expect(rows).toHaveCount(2);
  const heights = await rows.evaluateAll((list) =>
    list.map((row) => row.getBoundingClientRect().height),
  );
  expect(heights[0]).toBe(heights[1]);
  await page.setViewportSize({ width: 768, height: 640 });
  await expect
    .poll(() => rows.first().evaluate((row) => row.getBoundingClientRect().height))
    .toBe(heights[0]);
  await page.setViewportSize({ width: 1440, height: 850 });
  const reason = "调整图标上传限制。".repeat(25);
  await rows.first().getByText(reason).hover();
  await expect(page.getByRole("tooltip").filter({ hasText: reason })).toBeVisible();
  const copy = rows.first().getByText("f16a0642…9abc");
  await copy.hover();
  const id = "f16a0642-d14c-481a-955d-123456789abc";
  await expect(page.getByRole("tooltip").filter({ hasText: id })).toBeVisible();
  await copy.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(id);
});

test("有成员读取权限时按姓名选择，筛选请求携带成员编号并重置游标", async ({ page }) => {
  const reads = await openAudit(page, true, "CENTRAL", true, true);
  await page.getByText("文件管理员", { exact: true }).hover();
  await expect(page.getByRole("tooltip").filter({ hasText: "文件管理员 · 101" })).toBeVisible();
  await page.getByRole("button", { name: "下一页" }).click();
  await expect(page.getByText("第 2 页")).toBeVisible();
  await page.getByText("请选择操作者").click();
  const dialog = page.getByRole("dialog");
  await dialog
    .locator(".organization-picker-row")
    .getByText("文件管理员", { exact: true })
    .last()
    .click();
  await expect(dialog.getByRole("radio", { name: /文件管理员/ })).toBeChecked();
  await dialog.getByRole("button", { name: "确定" }).click();
  await expect(dialog).toBeHidden();
  const latest = () => reads.filter((url) => url.searchParams.get("source") === "FILE").pop();
  await expect.poll(() => latest()?.searchParams.get("actorId")).toBe("101");
  expect(latest()?.searchParams.has("cursor")).toBe(false);
  await expect(page.getByText("第 1 页")).toBeVisible();
});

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
  await page.getByText("应用图标 · 查看变更").click();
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
