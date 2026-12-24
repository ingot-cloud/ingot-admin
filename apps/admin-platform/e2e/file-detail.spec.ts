import { expect, test, type Locator, type Page } from "@playwright/test";
import { session } from "./file-fixture.js";

const path = "/platform/settings/files";
const longName = "设计评审会议纪要".repeat(10) + ".xlsx";
async function openFiles(page: Page) {
  const operations = ["read", "detail", "references", "configure", "disable"].map(
    (op) => "iam-platform:file-object:" + op,
  );
  const row = {
    fileId: "file-1",
    purpose: "MEMBER_AVATAR",
    contentType: "image/png",
    version: "2",
    policyVersion: "1",
    policyId: "MEMBER_AVATAR",
    size: 20335,
    storageId: "default",
    status: "ACTIVE",
    createdAt: new Date().toISOString(),
    effectiveAccess: "PRIVATE",
    overrides: {},
    operations,
    referenceCount: 1,
    restrictionReasons: ["SOURCE_LIMIT", "POLICY_LIMIT", "IN_USE"],
    variants: [],
  };
  const other = {
    ...row,
    fileId: "file-2",
    filename: longName,
    policyId: "BUSINESS_ATTACHMENT",
    purpose: "BUSINESS_ATTACHMENT",
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  const queries: URL[] = [];
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const url = new URL(route.request().url());
    const send = (data: unknown) => route.fulfill({ json: { code: "S0200", message: "", data } });
    if (url.pathname.endsWith("/files")) return send({ items: [row, other], total: 2, operations });
    if (url.pathname.endsWith("/statistics"))
      return send({ count: 2, bytes: 40670, uploadedToday: 2, pendingCleanup: 0 });
    if (url.pathname.endsWith("/files/file-1")) return send(row);
    if (url.pathname.endsWith("/files/file-2")) return send(other);
    if (url.pathname === "/api/bff/v1/audits/capabilities")
      return send({ mode: "LOCAL", enabled: true, sources: ["FILE"], supportsAllSources: false });
    if (url.pathname === "/api/bff/v1/audits" && url.searchParams.get("source") === "FILE") {
      queries.push(url);
      if (url.searchParams.get("fileId") === other.fileId) return send({ items: [] });
      return send({
        items: Array.from({ length: 20 }, (_, i) => ({
          id: String(i),
          fileId: row.fileId,
          occurredAt: row.createdAt,
          action: "UPLOAD",
          actorLabel: "操作者" + (i + 1),
          result: "COMMITTED",
          requestId: "op-" + i,
        })),
      });
    }
    return send({ items: [], total: 0 });
  });
  await session(page, path, "platform.settings.files", "文件管理", [
    ...operations,
    "iam-platform:file-audit:read",
  ]);
  await page.goto(path);
  await expect(page.getByRole("button", { name: "受限文件" })).toBeVisible();
  await expect(page.locator(".in-global-loading")).toBeHidden();
  return queries;
}

function bounds(locator: Locator) {
  return locator.evaluate((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    return { left, right, top, bottom, center: (top + bottom) / 2 };
  });
}

test("文件名、类型和操作在行内垂直居中，长名称不挤出类型", async ({ page }) => {
  await openFiles(page);
  const row = page.getByRole("row").filter({ hasText: "受限文件" });
  const { center } = await bounds(row);
  for (const label of ["受限文件", "image/png", "详情", "更多操作"]) {
    const text = row.getByText(label, { exact: true });
    expect(Math.abs((await bounds(text)).center - center)).toBeLessThanOrEqual(1);
  }
  const name = page.getByRole("button", { name: longName });
  await expect(name).toHaveAttribute("title", longName);
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const type = page.getByText("Excel", { exact: true });
  await expect(type).toBeInViewport();
  expect((await bounds(name)).right).toBeLessThan((await bounds(type)).left);
  await row.getByText("更多操作").click();
  await expect(page.getByRole("menuitem", { name: "停用" })).toBeVisible();
});

test("详情操作记录共用标签内边距，查询限于当前文件，表体滚动时工具与分页固定", async ({ page }) => {
  const queries = await openFiles(page);
  await page.getByRole("button", { name: "受限文件" }).click();
  const drawer = page.getByRole("dialog", { name: "文件详情" });
  const history = drawer.getByRole("tab", { name: "操作记录" });
  await history.hover();
  const heading = await bounds(drawer.getByRole("heading", { name: "受限文件" }));
  expect(heading.top - (await bounds(drawer.getByText("文件详情"))).bottom).toBeLessThanOrEqual(20);
  expect(queries).toHaveLength(0);
  await history.click();
  const last = drawer.getByText("操作者20", { exact: true });
  await expect(last).toBeAttached();
  expect(queries[0]?.searchParams.get("fileId")).toBe("file-1");
  await expect(drawer.getByRole("button", { name: "筛选条件" })).toHaveText("筛选");
  const tools = drawer.locator(".in-table__tools");
  const pager = drawer.getByRole("navigation", { name: "分页" });
  const toolsBox = await bounds(tools);
  const pagerBox = await bounds(pager);
  expect(toolsBox.left).toBe(heading.left);
  expect(toolsBox.top - (await bounds(drawer.getByRole("tablist"))).bottom).toBe(20);
  expect((await bounds(drawer.locator(".in-table__body"))).right).toBe(toolsBox.right);
  expect((await bounds(drawer)).bottom - pagerBox.bottom).toBe(20);
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await expect(drawer.getByText("操作者1", { exact: true })).not.toBeInViewport();
  expect(await bounds(tools)).toEqual(toolsBox);
  expect(await bounds(pager)).toEqual(pagerBox);
});

test("窄屏深色的文件摘要和标签固定，基本信息与访问设置各自滚动", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await openFiles(page);
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.getByRole("button", { name: longName }).click();
  const drawer = page.getByRole("dialog", { name: "文件详情" });
  const heading = drawer.getByRole("heading", { name: longName });
  const tabs = drawer.getByRole("tablist");
  await drawer.getByRole("tab", { name: "基本信息" }).hover();
  const initial = await bounds(tabs);
  await expect(heading).toHaveAttribute("title", longName);
  await expect(drawer.getByRole("tab", { name: "操作记录" })).toBeInViewport({ ratio: 1 });
  for (const [title, button] of [
    ["基本信息", "停用"],
    ["访问设置", "保存设置"],
  ]) {
    await drawer.getByRole("tab", { name: title }).click();
    const end = drawer.getByRole("button", { name: button });
    await end.scrollIntoViewIfNeeded();
    await expect(end).toBeInViewport({ ratio: 1 });
    await expect(heading).toBeInViewport({ ratio: 1 });
    expect(await bounds(tabs)).toEqual(initial);
    const panel = drawer.locator(".in-biz-tab-panel:visible");
    expect(await panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  }
  await page.setViewportSize({ width: 360, height: 600 });
  await drawer.getByRole("tab", { name: "操作记录" }).click();
  await expect(drawer.getByText("暂无数据")).toBeInViewport({ ratio: 1 });
  await expect(drawer.locator(".el-empty__image")).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByRole("navigation", { name: "分页" })).toBeInViewport({ ratio: 1 });
});
