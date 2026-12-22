import { test, expect, type Page } from "@playwright/test";
import { session } from "./file-fixture.js";
import { createHash } from "node:crypto";

const root = "/api/file/v1";
const path = "/platform/settings/files";
const url = "/files/v1/shared/" + "a".repeat(43);
const shareCode = "iam-platform:file-share:";
const objectCode = "iam-platform:file-object:";
const actions = ["read", "detail", "references", "download", "upload"].map((op) => objectCode + op);
const expiresAt = new Date(Date.now() + 3600_000).toISOString();
const document = Buffer.from("%PDF-1.7\ncontent\n%%EOF");
const sha256 = createHash("sha256").update(document).digest("hex");
const part = { partNo: 1, size: document.length, sha256 };
async function open(
  page: Page,
  mode: "normal" | "lost" | "list" | "resume" | "denied" | "cached",
  features: { multipartEnabled?: boolean } = { multipartEnabled: true },
) {
  const requests: string[] = [];
  const row = {
    fileId: "file-1",
    filename: "季度报告.pdf",
    purpose: "BUSINESS_ATTACHMENT",
    contentType: "application/pdf",
    version: "2",
    policyVersion: "1",
    policyId: "BUSINESS_ATTACHMENT",
    size: document.length,
    storageId: "default",
    status: "ACTIVE",
    createdAt: new Date().toISOString(),
    effectiveAccess: "SHARED",
    overrides: { access: "SHARED" },
    operations: actions,
    referenceCount: 1,
    restrictionReasons: [],
    variants: [],
  };
  const share = {
    id: "s1",
    version: "7",
    refId: "r1",
    fileId: "file-1",
    state: "ACTIVE",
    createdAt: row.createdAt,
    expiresAt,
    operations: [shareCode + "revoke"],
  };
  const link = {
    refId: "r1",
    source: "file",
    field: "content",
    boundAt: row.createdAt,
    effectiveAccess: "SHARED",
    operations: [objectCode + "download", shareCode + "create"],
  };
  const pending = {
    uploadId: "u1",
    purpose: "platform-file-upload",
    filename: "季度报告.pdf",
    contentType: "application/pdf",
    size: document.length,
    sha256,
    policyId: "BUSINESS_ATTACHMENT",
    receivedBytes: document.length,
    expiresAt,
    state: "CREATED",
  };
  let ifMatch: string | null = null;
  let body: string | null = null;
  let lostKey: string | null = null;
  const pageOf = (items: unknown[]) => ({
    items,
    total: String(items.length),
    page: 1,
    pageSize: 20,
  });
  await page.route(/^https?:\/\/[^/]+\/api\//, async (r) => {
    const req = r.request(),
      key = new URL(req.url()).pathname.slice(root.length);
    const send = (data: unknown, status = 200) =>
      r.fulfill({
        status,
        json: { code: status === 200 ? "S0200" : "ObjectNotFound", data, message: "" },
      });
    requests.push(req.method() + " " + key);
    if (key === "/platform/files")
      return send({ ...pageOf([row]), operations: actions, ...features });
    if (key === "/platform/files/statistics")
      return send({ bytes: 20, count: 1, uploadedToday: 1, pendingCleanup: 0 });
    if (key === "/platform/files/file-1") return send(row);
    if (key === "/platform/files/file-1/references") return send(pageOf([link]));
    if (key === "/platform/shares") return send(pageOf([share]));
    if (key === "/references/r1/shares") {
      lostKey = await req.headerValue("idempotency-key");
      return mode === "lost" ? r.abort("failed") : send({ share, path: url });
    }
    if (key === "/shares/s1") {
      if (req.method() === "GET") return send(share);
      ifMatch = await req.headerValue("if-match");
      body = req.postData();
      return send({ ...share, state: "REVOKED", version: "8", operations: [] });
    }
    if (key === "/uploads") return send({ ...pageOf([pending]), multipartEnabled: true });
    if (key === "/uploads/u1")
      return send({ ...pending, mode: "MULTIPART", parts: [part], partSize: 8388608 });
    if (key === "/uploads/u1/complete") {
      lostKey = await req.headerValue("idempotency-key");
      return r.abort("failed");
    }
    if (lostKey && key === "/operations/" + lostKey)
      return send({
        requestId: lostKey,
        state: "COMMITTED",
        result:
          mode === "resume"
            ? { uploadId: "u1", state: "BOUND", fileId: "file-1" }
            : { shareId: "s1" },
      });
    return send(null, 404);
  });
  const shareActions = mode === "denied" ? [] : [shareCode + "read", shareCode + "create"];
  if (mode === "list") {
    await session(
      page,
      path.replace("files", "file-shares"),
      "platform.settings.file.shares",
      "分享管理",
      shareActions,
    );
    await page.goto(path.replace("files", "file-shares"));
  } else {
    await session(
      page,
      path,
      "platform.settings.files",
      "文件管理",
      [...actions, ...shareActions],
      mode === "cached",
    );
    await page.goto(path);
    await expect(page.getByText(row.filename).first()).toBeVisible();
    if (mode !== "resume") {
      await page.getByRole("button", { name: "详情", exact: true }).click();
      await page.getByRole("tab", { name: /引用关系/ }).click();
      await expect(page.getByRole("button", { name: "下载", exact: true })).toBeVisible();
    }
  }
  return { requests, revocation: () => ({ ifMatch, body }) };
}
async function issue(page: Page) {
  await page.getByRole("button", { name: "创建分享" }).click();
  const dialog = page.getByRole("dialog", { name: "创建分享" });
  const time = new Date(Date.now() + 600_000);
  const pad = (x: number) => String(x).padStart(2, "0");
  const input = dialog.getByPlaceholder("选择到期时间");
  await input.fill(
    [time.getFullYear(), pad(time.getMonth() + 1), pad(time.getDate())].join("-") +
      " " +
      [pad(time.getHours()), pad(time.getMinutes()), "00"].join(":"),
  );
  await input.press("Enter");
  await dialog.getByPlaceholder("填写分享原因").fill("跨部门审批");
  await dialog.getByRole("button", { name: "生成链接" }).click();
  return dialog;
}

test("分享创建需同时具备页面权限及引用授权", async ({ page }) => {
  await open(page, "denied");
  await expect(page.getByRole("button", { name: "创建分享" })).toHaveCount(0);
});

test("首次复制后关闭即清除，链接不进入存储或路由", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-write", "clipboard-read"]);
  const seen: string[] = [];
  page.on("request", (r) => seen.push(r.url()));
  page.on("console", (m) => seen.push(m.text()));
  await open(page, "normal");
  const dialog = await issue(page);
  await expect(dialog.getByText(new RegExp(url))).toBeVisible();
  await dialog.getByRole("button", { name: "复制链接" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL(url, page.url()).href,
  );
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(page.getByText(new RegExp(url))).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      JSON.stringify([sessionStorage, localStorage, history.state, location.href]),
    ),
  ).not.toContain(url);
  expect(seen.join(" ")).not.toContain(url);
});

test("丢失创建回包只取本人撤销版本，按双引号版本无正文撤销", async ({ page }) => {
  const data = await open(page, "lost");
  const dialog = await issue(page);
  await dialog.getByRole("button", { name: "核对结果" }).click();
  await expect(dialog.getByText(/原链接无法/)).toBeVisible();
  await dialog.getByRole("button", { name: "撤销分享" }).click();
  await expect(dialog).toHaveCount(0);
  expect(data.requests.filter((r) => r === "POST /references/r1/shares")).toHaveLength(1);
  expect(data.requests).toContain("GET /shares/s1");
  expect(data.revocation()).toEqual({ ifMatch: '"7"', body: null });
});

test("分享列表仅凭服务端可执行动作撤销", async ({ page }) => {
  const data = await open(page, "list");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await page.getByRole("button", { name: "撤销分享" }).click();
  await expect.poll(data.revocation).toEqual({ ifMatch: '"7"', body: null });
});

async function choosePdf(page: Page, name: string, button = "选择文件") {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button, exact: true }).click();
  const picker = await chooser;
  await picker.setFiles({ name, mimeType: "application/pdf", buffer: document });
}

for (const features of [{ multipartEnabled: false }, {}, { multipartEnabled: true }]) {
  test(`分片开关为 ${features.multipartEnabled ?? "缺省"} 时普通上传和重新聚焦不探测会话`, async ({
    page,
  }) => {
    const { requests } = await open(page, "resume", features);
    await page.getByRole("button", { name: "上传文件" }).click();
    const dialog = page.getByRole("dialog", { name: "上传平台文件" });
    await expect(dialog.getByRole("button", { name: "选择文件" })).toBeEnabled();
    await expect(dialog.locator("input[type=file]")).toBeHidden();
    await expect(dialog.getByRole("status")).toHaveText("未选择文件");
    await expect(dialog.getByText("分片与续传")).toHaveCount(features.multipartEnabled ? 1 : 0);
    const refresh = page.waitForResponse(
      (r) => new URL(r.url()).pathname === root + "/platform/files",
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await refresh;
    await expect(dialog.getByRole("button", { name: "上传", exact: true })).toBeDisabled();
    expect(requests.filter((r) => r.includes("/uploads"))).toEqual([]);
    await expect(page.getByText("文件不存在或不可访问")).toHaveCount(0);
  });
}

test("窄屏选择长文件名和重新选择均不提交，名称与大小不挤出弹窗", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { requests } = await open(page, "resume", { multipartEnabled: false });
  await page.getByRole("button", { name: "上传文件" }).click();
  const dialog = page.getByRole("dialog", { name: "上传平台文件" });
  const name = "年度财务汇总报告".repeat(6) + ".pdf";
  await choosePdf(page, name);
  const filename = dialog.getByTitle(name);
  await expect(filename).toBeVisible();
  expect(await filename.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(dialog.getByText(document.length + " B")).toBeInViewport();
  await choosePdf(page, "附件.pdf", "重新选择");
  await expect(dialog.getByRole("status")).toContainText("附件.pdf");
  await expect(filename).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "上传", exact: true })).toBeEnabled();
  expect(requests.filter((r) => r.includes("/uploads"))).toEqual([]);
});

test("分片开启且本人没有任务时可新建，返回普通上传后停止刷新分片", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "resume");
  await page.evaluate(() => window.document.documentElement.classList.add("dark"));
  let reads = 0;
  await page.route("**/api/file/v1/uploads?*", (route) => {
    reads++;
    return route.fulfill({
      json: {
        code: "S0200",
        message: "",
        data: { multipartEnabled: true, page: 1, pageSize: 10, total: "0", items: [] },
      },
    });
  });
  await page.getByRole("button", { name: "上传文件" }).click();
  const dialog = page.getByRole("dialog", { name: "上传平台文件" });
  await dialog.getByText("分片与续传").click();
  await expect(dialog.getByText("暂无未完成的上传")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "选择文件" })).toBeEnabled();
  await expect(dialog.locator('input[accept=".pdf,.xlsx"]')).toBeHidden();
  await dialog.getByText("普通上传").click();
  await expect(dialog.getByRole("button", { name: "选择文件" })).toBeInViewport();
  const refresh = page.waitForResponse(
    (r) => new URL(r.url()).pathname === root + "/platform/files",
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refresh;
  expect(reads).toBe(1);
});

for (const status of [200, 404]) {
  test(`切换到分片时服务已关闭（${status}），安静返回普通上传并保留选择`, async ({ page }) => {
    await open(page, "resume");
    const requests: string[] = [];
    await page.route("**/api/file/v1/uploads?*", (route) => {
      const url = new URL(route.request().url());
      requests.push(url.search);
      return route.fulfill({
        status,
        json:
          status === 200
            ? {
                code: "S0200",
                message: "",
                data: { multipartEnabled: false, page: 1, pageSize: 10, total: "0", items: [] },
              }
            : { code: "ObjectNotFound", message: "文件不存在或不可访问", data: {} },
      });
    });
    await page.getByRole("button", { name: "上传文件" }).click();
    const dialog = page.getByRole("dialog", { name: "上传平台文件" });
    await choosePdf(page, "报告.pdf");
    expect(requests).toHaveLength(0);
    await dialog.getByText("分片与续传").click();
    await expect(dialog.getByText("分片与续传")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "重新选择" })).toBeVisible();
    await expect(dialog.getByRole("status")).toContainText("报告.pdf");
    await expect(dialog.getByRole("button", { name: "上传", exact: true })).toBeEnabled();
    await expect(page.getByText("文件不存在或不可访问")).toHaveCount(0);
    expect(requests).toEqual(["?mode=MULTIPART&page=1&pageSize=10"]);
  });
}

test("分片服务故障仍提示，普通上传可继续使用", async ({ page }) => {
  await open(page, "resume");
  await page.route("**/api/file/v1/uploads?*", (route) =>
    route.fulfill({
      status: 503,
      json: { code: "AuthorizationUnavailable", message: "文件请求未完成" },
    }),
  );
  await page.getByRole("button", { name: "上传文件" }).click();
  await page.getByText("分片与续传").click();
  await expect(page.getByText("文件请求未完成")).toBeVisible();
  await expect(page.getByRole("button", { name: "选择文件" })).toBeVisible();
});

test("刷新重开选择原文件，跳过已收片并核对丢失的完成响应", async ({ page }) => {
  const { requests } = await open(page, "resume");
  await page.reload();
  await page.getByRole("button", { name: "上传文件" }).click();
  await page.getByText("分片与续传").click();
  await page.getByRole("button", { name: "选择原文件续传" }).click();
  await choosePdf(page, "重选.pdf");
  await page.getByRole("button", { name: "继续上传" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(requests.filter((r) => r === "POST /uploads/u1/complete")).toHaveLength(1);
  expect(requests.some((r) => r.startsWith("GET /operations/"))).toBeTruthy();
  expect(requests).not.toContain("POST /uploads");
});

test("显示中的链接在页面离开时立即销毁，返回后不再展示", async ({ page }) => {
  await open(page, "normal");
  const dialog = await issue(page);
  await expect(dialog.getByText(new RegExp(url))).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(page.getByText(new RegExp(url))).toHaveCount(0);
  await page.getByRole("button", { name: "创建分享" }).click();
  await expect(page.getByPlaceholder("填写分享原因")).toHaveValue("");
  await expect(page.getByRole("button", { name: "复制链接" })).toHaveCount(0);
});

test("缓存文件页切换到分享管理后，返回不保留首次链接", async ({ page }) => {
  await open(page, "cached");
  const dialog = await issue(page);
  await expect(dialog.getByText(new RegExp(url))).toBeVisible();
  // 弹窗遮挡菜单，模拟由站内导航触发的路由切换。
  await page.getByText("分享管理", { exact: true }).first().dispatchEvent("click");
  await expect(page).toHaveURL(/settings\/file-shares$/);
  await expect(page.getByText(new RegExp(url))).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("button", { name: "创建分享" })).toBeVisible();
  await expect(page.getByText(new RegExp(url))).toHaveCount(0);
  await expect(page.getByRole("button", { name: "复制链接" })).toHaveCount(0);
});

test("创建分享不刷新文件和引用，避免限流丢失首次链接", async ({ page }) => {
  const { requests } = await open(page, "normal");
  // 详情与引用首次加载已完成，后续再读取时模拟同一用户并发超限。
  await page.route("**/api/file/v1/platform/files/**", (route) =>
    route.fulfill({ status: 429, json: { code: "FileThrottled", message: "请稍后重试" } }),
  );
  const dialog = await issue(page);
  await expect(dialog.getByText(new RegExp(url))).toBeVisible();
  expect(requests.filter((r) => r === "GET /platform/files")).toHaveLength(1);
  expect(requests.filter((r) => r === "POST /references/r1/shares")).toHaveLength(1);
});

test("取消回包丢失后拒绝其他会话回执，沿用原操作号且只取消一次", async ({ page }) => {
  await open(page, "resume");
  const keys: string[] = [],
    lookups: string[] = [];
  await page.route("**/api/file/v1/uploads/u1", async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    keys.push((await route.request().headerValue("idempotency-key")) ?? "");
    return route.abort("failed");
  });
  await page.route("**/api/file/v1/operations/*", (route) => {
    const requestId = route.request().url().split("/").at(-1) ?? "";
    lookups.push(requestId);
    const result = { uploadId: lookups.length === 1 ? "other" : "u1", state: "CANCELLED" };
    return route.fulfill({
      json: { code: "S0200", data: { requestId, state: "COMMITTED", result } },
    });
  });
  await page.getByRole("button", { name: "上传文件" }).click();
  await page.getByText("分片与续传").click();
  const cancel = page.getByRole("button", { name: "取消原单" });
  const lookup = page.getByRole("button", { name: "核对原单", exact: true });
  await cancel.click();
  await expect(lookup).toBeVisible();
  await lookup.click();
  await expect(page.getByText("原操作结果待核对")).toBeVisible();
  await expect(cancel).toBeDisabled();
  await lookup.click();
  await expect(lookup).toHaveCount(0);
  await expect(page.getByText("原操作已提交，请核对会话")).toBeVisible();
  expect(keys).toHaveLength(1);
  expect(keys[0]).toHaveLength(36);
  expect(lookups).toEqual([keys[0], keys[0]]);
});
