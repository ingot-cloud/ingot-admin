import { expect, test, type Page, type Route } from "@playwright/test";
import { session } from "./file-fixture.js";

const path = "/platform/settings/files";
const avatar = { refId: "avatar-ref", version: "1" };
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function thumbnail(route: Route, active: boolean) {
  expect(route.request().postDataJSON()).toEqual({ refIds: [avatar.refId], size: "SMALL" });
  const form = new FormData();
  const item = active
    ? { ...avatar, status: "OK", part: "p0", contentType: "image/png", bytes: png.length }
    : { refId: avatar.refId, status: "UNAVAILABLE" };
  form.set("manifest", JSON.stringify({ size: "SMALL", items: [item] }));
  if (active) form.set("p0", new Blob([png], { type: "image/png" }), "avatar.png");
  const response = new Response(form);
  return route.fulfill({
    contentType: response.headers.get("content-type")!,
    body: Buffer.from(await response.arrayBuffer()),
  });
}

async function open(page: Page, mode: "normal" | "mismatch" | "lost" | "rejected" = "normal") {
  const actions = ["read", "detail", "disable", "enable"].map(
    (op) => "iam-platform:file-object:" + op,
  );
  let active = mode === "normal";
  let revision = 2;
  const writes: { key: string; body: unknown }[] = [];
  const reads: boolean[] = [];
  const checks: string[] = [];
  const image = page.locator(".in-user-dropdown .in-avatar img");
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    const send = (data: unknown) => route.fulfill({ json: { code: "S0200", message: "", data } });
    const fileId = "file-1";
    const row = {
      fileId,
      version: String(revision),
      policyVersion: "1",
      policyId: "MEMBER_AVATAR",
      purpose: "MEMBER_AVATAR",
      contentType: "image/png",
      size: png.length,
      storageId: "default",
      createdAt: "2026-12-22T02:00:00Z",
      effectiveAccess: "PRIVATE",
      overrides: {},
      referenceCount: "1",
      restrictionReasons: ["IN_USE"],
      variants: [],
      status: active ? "ACTIVE" : "DISABLED",
      operations: actions.filter((op) => !op.endsWith(active ? ":enable" : ":disable")),
    };
    if (url.endsWith("/thumbnails/batch")) {
      reads.push(active);
      return thumbnail(route, active);
    }
    if (url.endsWith("/platform/files")) return send({ items: [row], total: "1", operations: [] });
    if (url.endsWith("/files/statistics"))
      return send({ count: 1, bytes: png.length, uploadedToday: 1, pendingCleanup: 0 });
    if (url.endsWith("/files/file-1")) return send(row);
    if (url.endsWith("/files/file-1/actions") && request.method() === "POST") {
      const body = request.postDataJSON();
      writes.push({ key: (await request.headerValue("idempotency-key"))!, body });
      if (mode === "rejected")
        return route.fulfill({
          status: 409,
          json: { code: "FileStateConflict", message: "状态冲突" },
        });
      active = body.action === "ENABLE";
      revision++;
      if (mode === "lost") return route.abort("failed");
      return send({
        fileId: mode === "mismatch" ? "wrong" : fileId,
        version: String(revision),
        status: active ? "ACTIVE" : "DISABLED",
      });
    }
    if (url.includes("/operations/")) {
      const requestId = url.split("/").at(-1)!;
      checks.push(requestId);
      return send({ requestId, state: "COMMITTED" });
    }
    return send({ items: [], total: 0 });
  });
  await session(page, path, "platform.settings.files", "文件管理", actions, false, avatar);
  await page.goto(path);
  await expect(page.getByRole("button", { name: "受限文件" })).toBeVisible();
  await expect.poll(() => reads.length).toBe(1);
  return { writes, reads, checks, image };
}

test("列表停用、详情回车启用均只提交一次，引用不变时头像也能恢复", async ({ page }) => {
  const { image, writes, reads } = await open(page);
  await expect(image).toBeVisible();
  await page.getByText("更多操作").click();
  await page.getByRole("menuitem", { name: "停用" }).click();
  const disable = page.getByRole("dialog", { name: "停用" });
  await disable.getByRole("textbox").fill(" 临时停用 ");
  await disable.getByRole("button", { name: "确认停用" }).click();
  await expect(page.getByText("文件已停用", { exact: true })).toBeVisible();
  await expect(page.getByText("已停用", { exact: true })).toBeVisible();
  await expect(image).toHaveCount(0);
  await expect.poll(() => reads).toEqual([true, false]);
  await page.getByRole("button", { name: "详情" }).click();
  await page
    .getByRole("dialog", { name: "文件详情" })
    .getByRole("button", { name: "启用" })
    .click();
  const enable = page.getByRole("dialog", { name: "启用" });
  const reason = enable.getByRole("textbox");
  await reason.fill("   ");
  await reason.press("Enter");
  await expect(enable.getByRole("button", { name: "确认启用" })).toBeDisabled();
  await reason.fill("恢复头像");
  await reason.press("Enter");
  await expect(page.getByText("文件已启用", { exact: true })).toBeVisible();
  await expect(page.getByText("正常", { exact: true })).toBeVisible();
  await expect(image).toBeVisible();
  expect(reads).toEqual([true, false, true]);
  expect(writes.map((x) => x.body)).toEqual([
    { action: "DISABLE", reason: "临时停用", expectedVersion: "2", expectedPolicyVersion: "1" },
    { action: "ENABLE", reason: "恢复头像", expectedVersion: "3", expectedPolicyVersion: "1" },
  ]);
  expect(writes[0]!.key).toBeTruthy();
  expect(writes[1]!.key).toBeTruthy();
  expect(writes[1]!.key).not.toBe(writes[0]!.key);
});

async function enable(page: Page, mode: "lost" | "mismatch" | "rejected") {
  const state = await open(page, mode);
  await page.getByText("更多操作").click();
  await page.getByRole("menuitem", { name: "启用" }).click();
  const dialog = page.getByRole("dialog", { name: "启用" });
  await dialog.getByRole("textbox").fill("恢复头像");
  await dialog.getByRole("button", { name: "确认启用" }).click();
  return { ...state, dialog };
}

test("启用被拒绝时仍显示已停用，不重发或重取头像", async ({ page }) => {
  const { writes, reads } = await enable(page, "rejected");
  await expect(page.getByText("记录已变更或正在使用，请核对后再操作")).toBeVisible();
  await expect(page.getByText("已停用", { exact: true })).toBeVisible();
  await expect(page.getByText("文件已启用", { exact: true })).toHaveCount(0);
  expect(reads).toEqual([false]);
  expect(writes).toHaveLength(1);
});

test("启用回执目标不符时保持占位，只在原单核对成功后恢复", async ({ page }) => {
  const { image, writes, reads, checks, dialog } = await enable(page, "mismatch");
  const check = dialog.getByRole("button", { name: "核对结果" });
  await expect(check).toBeVisible();
  await expect(page.getByText("文件已启用", { exact: true })).toHaveCount(0);
  await expect(image).toHaveCount(0);
  expect(reads).toEqual([false]);
  await check.click();
  await expect(image).toBeVisible();
  expect(checks).toEqual([writes[0]!.key]);
  expect(writes).toHaveLength(1);
});

test("启用回包丢失后关闭弹窗，列表核对原单也能重取头像", async ({ page }) => {
  const { image, writes, reads, checks, dialog } = await enable(page, "lost");
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(page.getByText("文件已启用", { exact: true })).toHaveCount(0);
  expect(reads).toEqual([false]);
  await page.getByRole("button", { name: "核对结果" }).click();
  await expect(image).toBeVisible();
  expect(checks).toEqual([writes[0]!.key]);
  expect(writes).toHaveLength(1);
});
