import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import { session } from "./file-fixture.js";

const path = "/platform/settings/file-policies";
const read = "iam-platform:file-policy:read";
const update = "iam-platform:file-policy:update";

async function openPolicies(
  page: Page,
  sessionEdit: boolean,
  policyEdit: boolean,
  purpose = "MEMBER_AVATAR",
) {
  const attachment = purpose === "BUSINESS_ATTACHMENT";
  const policy = {
    id: purpose,
    name: attachment ? "业务附件策略" : "成员头像策略",
    purpose,
    version: "1",
    access: "PRIVATE",
    allowedTypes: attachment ? ["application/pdf"] : ["image/png"],
    sizes: ["SMALL"],
    maxBytes: attachment ? 64 * 1024 ** 2 : 5 * 1024 ** 2,
    uploadTtlSeconds: 600,
    allowShare: false,
    shareMaxSeconds: 0,
    orphanDays: 3,
    trashDays: 7,
    operations: policyEdit ? [read, update] : [read],
  };
  const limits = {
    accessModes: [policy.access],
    allowedTypes: policy.allowedTypes,
    sizes: policy.sizes,
    maxBytes: attachment ? 1024 ** 3 : policy.maxBytes,
    maxUploadTtlSeconds: 3600,
    maxShareSeconds: 0,
    canShare: false,
  };
  const calls: Request[] = [];
  await page.route("**/api/file/v1/platform/policies**", (route) => {
    const req = route.request();
    if (req.method() !== "GET") calls.push(req);
    const pathname = new URL(req.url()).pathname;
    if (pathname.endsWith("/preview")) {
      const data = {
        previewId: "preview-" + calls.length,
        expiresAt: new Date(Date.now() + 300000).toISOString(),
        affectedFiles: "3",
        affectedShares: "1",
        conflicts: req.postDataJSON().maxBytes < 1024 ? ["SOURCE_LIMIT"] : [],
      };
      return route.fulfill({ json: { code: "S0200", message: "", data } });
    }
    const data = pathname.endsWith("/policies")
      ? { items: [policy], total: "1", page: 1, pageSize: 100 }
      : { ...policy, limits };
    return route.fulfill({ json: { code: "S0200", message: "", data } });
  });
  await session(
    page,
    path,
    "platform.settings.file.policies",
    "文件策略",
    sessionEdit ? [read, update] : [read],
  );
  await page.goto(path);
  await expect(page.getByRole("button", { name: policy.name })).toBeVisible();
  return calls;
}

function bounds(locator: Locator) {
  return locator.evaluate((el) => {
    const { top, bottom, left } = el.getBoundingClientRect();
    return { top, bottom, left };
  });
}

test("用途策略仅从模板名称开始滚动，顶部摘要和底部操作保持固定", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 620 });
  const writes = await openPolicies(page, true, true);
  await page.getByRole("button", { name: "配置", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "用途策略" });
  const heading = drawer.getByRole("heading", { name: /模板版本/ });
  const rules = drawer.getByText(/用途允许/);
  const fields = drawer.getByRole("region", { name: "策略表单" });
  const name = fields.getByText("模板名称", { exact: true });
  const save = drawer.getByRole("button", { name: "保存策略" });
  await heading.hover();
  const summary = await bounds(heading);
  const footer = await bounds(save);
  expect(summary.top - (await bounds(drawer.getByText("用途策略"))).bottom).toBeLessThanOrEqual(20);
  await expect(name).toBeInViewport({ ratio: 1 });
  expect((await bounds(name)).left).toBe(summary.left);
  await fields.press("End");
  await expect(fields.getByPlaceholder("填写本次调整原因")).toBeInViewport({ ratio: 1 });
  await expect(name).not.toBeInViewport();
  expect(await fields.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(rules).toBeInViewport({ ratio: 1 });
  await expect(save).toBeInViewport({ ratio: 1 });
  expect(await bounds(heading)).toEqual(summary);
  expect(await bounds(save)).toEqual(footer);
  await page.setViewportSize({ width: 1280, height: 1160 });
  await expect.poll(() => fields.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await expect(name).toBeInViewport({ ratio: 1 });
  expect(writes).toEqual([]);
});

test("回收站保留期支持键盘查看，缺少策略操作时显示只读提示", async ({ page }) => {
  const writes = await openPolicies(page, true, false);
  await expect(page.getByRole("cell", { name: "7 天" })).toBeVisible();
  const hint = page.getByRole("button", { name: "回收站保留期说明" });
  await hint.focus();
  await expect(page.getByRole("tooltip")).toContainText("从文件移入回收站时开始计算");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tooltip")).toBeHidden();
  await page.getByRole("button", { name: "查看", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("只读")).toBeVisible();
  await expect(drawer.getByText(/调整全域文件策略/)).toBeVisible();
  await expect(drawer.getByText(/正常使用中的文件不会因此过期/)).toBeVisible();
  await expect(drawer.getByPlaceholder("填写保留天数")).toBeDisabled();
  await expect(drawer.getByPlaceholder("填写大小上限")).toBeDisabled();
  await expect(drawer.getByRole("combobox", { name: "大小单位" })).toBeDisabled();
  await expect(drawer.getByRole("group", { name: "常用文件大小" })).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: /预览影响|保存策略/ })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("窄屏深色下即使策略允许修改，会话缺少权限时也只提供查看", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const writes = await openPolicies(page, false, true);
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.getByRole("button", { name: "查看", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText(/调整全域文件策略/)).toBeInViewport();
  const fields = drawer.getByRole("region", { name: "策略表单" });
  const help = fields.getByText(/期满后才可永久删除/);
  await help.scrollIntoViewIfNeeded();
  await expect(help).toBeInViewport({ ratio: 1 });
  expect(await fields.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await fields.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await expect(drawer.getByText(/调整全域文件策略/)).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByText(/用途允许/)).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByRole("button", { name: "保存策略" })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("编辑后自动检查影响，填写原因后仅保存最新检查通过的草稿", async ({ page }) => {
  const calls = await openPolicies(page, true, true);
  await page.getByRole("button", { name: "配置", exact: true }).click();
  const drawer = page.getByRole("dialog");
  const save = drawer.getByRole("button", { name: "保存策略" });
  const reason = drawer.getByPlaceholder("填写本次调整原因");
  await expect(drawer.locator(".el-drawer__footer").getByRole("button")).toHaveText([
    "取消",
    "保存策略",
  ]);
  const days = drawer.getByPlaceholder("填写保留天数");
  await expect(days).toBeEnabled();
  await expect(drawer.getByText(/调整全域文件策略/)).toHaveCount(0);
  await days.fill("14");
  await days.blur();
  await expect(drawer.getByRole("status")).toContainText("影响 3 个文件、1 个分享");
  await expect(save).toBeDisabled();
  await reason.fill(" 调整回收期限 ");
  await expect(save).toBeEnabled();
  await days.fill("21");
  await days.blur();
  await expect(save).toBeDisabled();
  await expect(save).toBeEnabled();
  expect(calls.map((r) => r.method())).toEqual(["POST", "POST"]);
  expect(calls[0]?.postDataJSON()).toEqual({ expectedVersion: "1", trashDays: 14 });
  expect(calls[1]?.postDataJSON()).toEqual({ expectedVersion: "1", trashDays: 21 });
  await save.click();
  await expect(drawer).toHaveCount(0);
  expect(calls.map((r) => r.method())).toEqual(["POST", "POST", "PATCH"]);
  expect(calls[2]?.postDataJSON()).toEqual({
    expectedVersion: "1",
    trashDays: 21,
    reason: "调整回收期限",
    previewId: "preview-2",
  });
  expect(calls[2]?.headers()["idempotency-key"]).toBeTruthy();
});

test("窄屏下检查失败可以重试，冲突时禁止保存，取消不提交", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 650 });
  const calls = await openPolicies(page, true, true);
  await page.route("**/policies/*/preview", (route) => route.abort(), { times: 1 });
  await page.getByRole("button", { name: "配置", exact: true }).click();
  const drawer = page.getByRole("dialog");
  const save = drawer.getByRole("button", { name: "保存策略" });
  await drawer.getByPlaceholder("填写本次调整原因").fill("调整大小上限");
  const size = drawer.getByPlaceholder("填写大小上限");
  await expect(size).toHaveValue("5");
  await drawer.getByText("MiB", { exact: true }).click();
  await expect(page.getByRole("option", { name: "GiB", exact: true })).toHaveCount(0);
  await page.getByRole("option", { name: "B", exact: true }).click();
  await expect(size).toHaveValue("5242880");
  await size.fill("512");
  await size.blur();
  await expect(drawer.getByText(/无法检查影响/)).toBeInViewport();
  await expect(save).toBeDisabled();
  await drawer.getByRole("button", { name: "重试" }).click();
  await expect(drawer.getByText(/已有文件不符合/)).toBeInViewport({ ratio: 1 });
  await expect(save).toBeDisabled();
  const presets = drawer.getByRole("group", { name: "常用文件大小" });
  await expect(presets.getByRole("button")).toHaveText(["512 KiB", "1 MiB", "2 MiB", "5 MiB"]);
  await presets.getByRole("button", { name: "2 MiB" }).click();
  await expect(size).toHaveValue("2");
  await expect(save).toBeEnabled();
  expect(calls[1]?.postDataJSON()).toEqual({ expectedVersion: "1", maxBytes: 2097152 });
  await drawer.getByRole("button", { name: "取消" }).click();
  await expect(drawer).toHaveCount(0);
  expect(calls.map((r) => r.method())).toEqual(["POST", "POST"]);
});

test("附件支持 GiB 快捷设置，单位换算保留有效预览，超限与非整数字节阻止保存", async ({ page }) => {
  const calls = await openPolicies(page, true, true, "BUSINESS_ATTACHMENT");
  await page.getByRole("button", { name: "配置", exact: true }).click();
  const drawer = page.getByRole("dialog");
  const size = drawer.getByPlaceholder("填写大小上限");
  const save = drawer.getByRole("button", { name: "保存策略" });
  await expect(size).toHaveValue("64");
  await drawer.getByPlaceholder("填写本次调整原因").fill("调整业务附件上限");
  await drawer.getByRole("button", { name: "1 GiB", exact: true }).click();
  await expect(size).toHaveValue("1");
  await expect(save).toBeEnabled();
  expect(calls[0]?.postDataJSON()).toEqual({ expectedVersion: "1", maxBytes: 1073741824 });
  await drawer.getByText("GiB", { exact: true }).click();
  await page.getByRole("option", { name: "MiB", exact: true }).click();
  await expect(size).toHaveValue("1024");
  await expect(save).toBeEnabled();
  await size.fill("1025");
  await expect(drawer.getByText("文件大小不能超过 1 GiB")).toBeVisible();
  await expect(save).toBeDisabled();
  await size.fill("0.1");
  await expect(drawer.getByText(/换算后须为整数字节/)).toBeVisible();
  await expect(save).toBeDisabled();
  await size.fill("1.5");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(drawer).toHaveCount(0);
  expect(calls.map((r) => r.method())).toEqual(["POST", "POST", "PATCH"]);
  expect(calls[1]?.postDataJSON()).toEqual({ expectedVersion: "1", maxBytes: 1572864 });
  expect(calls[2]?.postDataJSON()).toEqual({
    expectedVersion: "1",
    maxBytes: 1572864,
    previewId: "preview-2",
    reason: "调整业务附件上限",
  });
});
