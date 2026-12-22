import { expect, test } from "@playwright/test";
import { session } from "./file-fixture.js";

const pages = [
  ["files", "文件管理", "files", "object"],
  ["file-policies", "文件策略", "file.policies", "policy"],
  ["file-storages", "存储管理", "file.storages", "storage"],
  ["file-trash", "文件回收站", "file.trash", "object"],
  ["file-audits", "文件操作日志", "file.audits", "audit"],
  ["file-shares", "分享管理", "file.shares", "share"],
];

for (const [slug, title, view, resource] of pages) {
  const actions = [`iam-platform:file-${resource}:read`];
  if (slug === "file-trash") actions.push("iam-platform:file-object:trash");

  test(`${title}可直接打开文件中心使用说明`, async ({ page }) => {
    const path = "/platform/settings/" + slug;
    // 列表不可用时也应能查阅静态帮助。
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) =>
      route.fulfill({ status: 503, json: { code: "Unavailable", message: "暂不可用" } }),
    );
    await session(page, path, "platform.settings." + view, title, actions);
    await page.goto(path);
    await page.getByRole("button", { name: "使用说明" }).click();
    await expect(page).toHaveURL(/\/platform-file-center(?:[?#]|$)/);
    await expect(page.getByText("在文件中心查找业务附件", { exact: false }).first()).toBeVisible();
  });
}
