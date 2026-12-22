import { expect, test, type Page } from "@playwright/test";
import { session } from "./file-fixture.js";

const path = "/platform/settings/file-policies";
const read = "iam-platform:file-policy:read";
const update = "iam-platform:file-policy:update";

async function openPolicies(page: Page, sessionEdit: boolean, policyEdit: boolean) {
  const policy = {
    id: "MEMBER_AVATAR",
    name: "成员头像策略",
    purpose: "MEMBER_AVATAR",
    version: "1",
    access: "PRIVATE",
    allowedTypes: ["image/png"],
    sizes: ["SMALL"],
    maxBytes: 5242880,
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
    maxBytes: policy.maxBytes,
    maxUploadTtlSeconds: 3600,
    maxShareSeconds: 0,
    canShare: false,
  };
  const writes: string[] = [];
  await page.route("**/api/file/v1/platform/policies**", (route) => {
    const req = route.request();
    if (req.method() !== "GET") writes.push(req.method());
    const data = new URL(req.url()).pathname.endsWith("/policies")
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
  return writes;
}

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
  const help = drawer.getByText(/期满后才可永久删除/);
  await help.scrollIntoViewIfNeeded();
  await expect(help).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByRole("button", { name: "保存策略" })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("具备两项授权时可以配置保留期，保存前仍需预览", async ({ page }) => {
  const writes = await openPolicies(page, true, true);
  await page.getByRole("button", { name: "配置", exact: true }).click();
  const drawer = page.getByRole("dialog");
  const days = drawer.getByPlaceholder("填写保留天数");
  await expect(days).toBeEnabled();
  await expect(drawer.getByText(/调整全域文件策略/)).toHaveCount(0);
  await days.fill("14");
  await days.blur();
  await expect(drawer.getByRole("button", { name: "预览影响" })).toBeEnabled();
  await expect(drawer.getByRole("button", { name: "保存策略" })).toBeDisabled();
  expect(writes).toEqual([]);
});
