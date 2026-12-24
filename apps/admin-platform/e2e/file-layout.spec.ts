import { expect, test, type Page } from "@playwright/test";
import { session } from "./file-fixture.js";

async function openList(page: Page, slug: string, title: string, resource: string) {
  const path = "/platform/settings/" + slug;
  const actions = ["iam-platform:file-" + resource + ":read"];
  if (resource === "storage") actions.push("iam-platform:file-storage:migrate");
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const url = new URL(route.request().url());
    const send = (data: unknown) => route.fulfill({ json: { code: "S0200", message: "", data } });
    if (url.pathname.endsWith("/statistics"))
      return send({ count: 0, bytes: 0, uploadedToday: 0, pendingCleanup: 0 });
    if (url.pathname.endsWith("/policies"))
      return send({
        items: ["默认应用图标", "受限应用图标"].map((name, id) => ({
          id: String(id),
          name,
          purpose: "APPLICATION_ICON",
          access: "PRIVATE",
          maxBytes: 5242880,
          trashDays: 7,
          version: "1",
          operations: [],
        })),
        total: 2,
      });
    if (url.pathname.endsWith("/storages"))
      return send({
        items: [
          {
            id: "default",
            name: "默认私有空间",
            driver: "MINIO",
            configRef: "primary",
            status: "ACTIVE",
            usedBytes: 0,
            operations: [],
          },
        ],
        total: 1,
      });
    if (url.pathname.endsWith("/jobs/m-1"))
      return send({ kind: "MIGRATE", state: "SUCCEEDED", total: 2, processed: 2 });
    if (url.pathname === "/api/bff/v1/audits/capabilities")
      return send({ mode: "LOCAL", enabled: true, sources: ["FILE"], supportsAllSources: false });
    if (url.pathname === "/api/bff/v1/audits" && url.searchParams.get("source") === "FILE")
      return send({ items: [], nextCursor: url.searchParams.has("cursor") ? null : "second" });
    return send({ items: [], total: 0 });
  });
  await session(page, path, "platform.settings." + slug.replace("-", "."), title, actions);
  await page.goto(path);
  await expect(page.locator(".in-table__body")).toBeVisible();
  await expect(page.locator(".in-global-loading")).toBeHidden();
}

async function box(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { left, top, right, bottom };
  });
}

test("文件统计卡片与表格对齐，页头和列表间保留标准间距", async ({ page }) => {
  await openList(page, "files", "文件管理", "object");
  await expect(page.getByText("待清理", { exact: true })).toBeVisible();
  const frame = await box(page, ".in-page-frame__body");
  const metrics = await box(page, ".metrics");
  const table = await box(page, ".in-table__body");
  const title = await box(page, ".in-table__meta");
  expect(metrics.top - frame.top).toBe(20);
  expect(metrics.left).toBe(table.left);
  expect(metrics.right).toBe(table.right);
  expect(title.top - metrics.bottom).toBe(20);
});

test("文件策略在窄屏显示完整名称且筛选项不超出表格", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openList(page, "file-policies", "文件策略", "policy");
  for (const name of ["默认应用图标", "受限应用图标"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport();
  }
  const toolbar = await box(page, ".in-table__tools-start");
  expect(toolbar.right).toBeLessThanOrEqual((await box(page, ".in-table__body")).right);
  expect(
    (await box(page, ".in-table__tools")).top - (await box(page, ".in-page-frame__body")).top,
  ).toBe(20);
});

test("存储管理的迁移进度与状态筛选同行，无可用操作时不留空列", async ({ page }) => {
  await openList(page, "file-storages", "存储管理", "storage");
  await expect(page.getByText("默认私有空间")).toBeVisible();
  const frame = await box(page, ".in-page-frame__body");
  const toolbar = await box(page, ".in-table__tools");
  const input = await box(page, 'input[placeholder="输入迁移任务号"]');
  expect(toolbar.top - frame.top).toBe(20);
  expect(input.top).toBeGreaterThanOrEqual(toolbar.top);
  expect(input.bottom).toBeLessThanOrEqual(toolbar.bottom);
  expect((await box(page, ".in-table__body")).top - toolbar.bottom).toBe(20);
  await expect(page.getByRole("columnheader", { name: "操作" })).toHaveCount(0);
  await page.getByPlaceholder("输入迁移任务号").fill("m-1");
  await page.getByRole("button", { name: "查询迁移进度" }).click();
  await expect(page.getByText("迁移已完成")).toBeVisible();
  expect((await box(page, ".in-table__tools-start")).top).toBe(toolbar.top);
});

test("文件日志的游标翻页保留底部与右侧间距并可前后翻页", async ({ page }) => {
  await openList(page, "file-audits", "文件操作日志", "audit");
  const next = page.getByRole("button", { name: "下一页" });
  await expect(next).toBeEnabled();
  const frame = await box(page, ".in-page-frame__body");
  const button = await next.evaluate((el) => el.getBoundingClientRect().toJSON());
  expect(frame.bottom - button.y - button.height).toBe(20);
  expect(frame.right - button.x - button.width).toBeGreaterThanOrEqual(20);
  await next.click({ position: { x: button.width - 5, y: button.height / 2 } });
  await expect(page.getByText("第 2 页")).toBeVisible();
  await page.getByRole("button", { name: "上一页" }).click();
  await expect(page.getByText("第 1 页")).toBeVisible();
  await expect(next).toBeEnabled();
});

test("窄屏深色模式下迁移查询换行，显示进度后仍可查看空间", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openList(page, "file-storages", "存储管理", "storage");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.getByPlaceholder("输入迁移任务号").fill("m-1");
  const query = page.getByRole("button", { name: "查询迁移进度" });
  await query.click();
  await expect(page.getByText("迁移已完成")).toBeVisible();
  const toolbar = await box(page, ".in-table__tools");
  expect(await query.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(toolbar.top);
  expect((await box(page, ".migration-job")).right).toBeLessThanOrEqual(toolbar.right);
  expect((await box(page, ".in-table__body")).top - toolbar.bottom).toBe(20);
  await expect(page.getByText("默认私有空间")).toBeInViewport();
});
