import { session } from "./file-fixture.js";
import { expect, test, type Page } from "@playwright/test";

const path = "/platform/settings/file-storages";
const api = "/api/file/v1/platform";
const name = "platform.settings.file.storages";
const code = (action: string) => "iam-platform:file-storage:" + action;
const reason = "核对容量";

async function open(
  page: Page,
  mode: "write" | "off" | "lost" | "conflict" | "full" | "tenant" | "migration" = "write",
) {
  let attempts = 0;
  const actionCodes = ["read", "quota", "create", "update"].map(code);
  const writes: Array<{ url: string; method: string; key: string; body: unknown }> = [];
  const checks: string[] = [];
  let operations = mode === "off" ? [] : actionCodes;
  if (mode === "tenant") {
    operations = [...actionCodes];
    actionCodes.push("iam-platform:file-object:cross-tenant", "iam-platform:tenant:read");
  }
  if (mode === "migration") actionCodes.push(code("migrate"));
  const row = {
    id: "default",
    name: "默认私有空间",
    version: "7",
    status: mode === "migration" ? "DRAINING" : "ACTIVE",
    driver: "MINIO",
    configRef: "primary",
    usedBytes: 40,
    quotaBytes: 512,
  };
  const quota = {
    id: "q1",
    storageId: "default",
    version: "3",
    usedBytes: 40,
    reservedBytes: 10,
    limitBytes: 256,
  };
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const key = url.pathname;
    const send = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        json: { code: status === 200 ? "S0200" : "ObjectNotFound", message: "", data },
      });
    if (key === "/api/iam/v1/platform/tenants" && mode === "tenant")
      return send({
        items: [{ record: { id: "42", name: "测试组织" } }],
        total: 1,
        page: 1,
        pageSize: 20,
      });
    if (key.startsWith("/api/file/v1/operations/")) {
      const requestId = key.split("/").at(-1);
      checks.push(key);
      if (mode === "migration")
        return send({ requestId, state: "COMMITTED", result: { jobId: "m-job" } });
      return send({ requestId, state: mode === "lost" ? "COMMITTED" : "FAILED" });
    }
    if (!key.startsWith(api + "/")) return send(null, 404);
    if (request.method() === "GET") {
      if (key === api + "/jobs/m-job") {
        attempts++;
        return send({
          jobId: "m-job",
          kind: "MIGRATE",
          total: 3,
          processed: attempts <= 2 ? 0 : 2,
          state: attempts <= 2 ? "QUEUED" : "FAILED",
          errorCode: attempts <= 2 ? undefined : "RevisionConflict",
        });
      }
      if (key === api + "/storages" && url.searchParams.get("status") === "ACTIVE")
        return send({
          items: [{ ...row, id: "dest", name: "备用空间", status: "ACTIVE", operations }],
          total: "1",
          page: 1,
          pageSize: 20,
        });
      if (key === api + "/storages")
        return send({ items: [{ ...row, operations }], page: 1, pageSize: 20, total: "1" });
      if (key === api + "/quotas" && mode === "tenant" && url.searchParams.get("tenantId") === "42")
        return send({ items: [], page: 1, pageSize: 20, total: "0" });
      if (key === api + "/quotas" && url.searchParams.get("storageId") === "default")
        return send({ items: [quota], page: 1, pageSize: 20, total: "1" });
      return send(null, 404);
    }
    const id = await request.headerValue("idempotency-key");
    writes.push({
      url: key,
      method: request.method(),
      key: id ?? "",
      body: request.postDataJSON(),
    });
    if (mode === "lost" || mode === "migration") return route.abort("failed");
    if (mode === "conflict" || mode === "full")
      return route.fulfill({
        status: mode === "full" ? 413 : 409,
        json: {
          code: mode === "full" ? "FileLimitExceeded" : "RevisionConflict",
          message: "拒绝",
          data: {},
        },
      });
    return send(key.endsWith("/quota") ? quota : row);
  });
  await session(page, path, name, "存储管理", actionCodes);
  await page.goto(path);
  await expect(page.getByText(row.name, { exact: true })).toBeVisible();
  return {
    writes,
    checks,
    revoke: async () => {
      operations = [code("read")];
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    },
  };
}

test("新建仅提交别名，编辑清空上限，撤权关闭草稿", async ({ page }) => {
  const { writes, revoke } = await open(page);
  await page.getByRole("button", { name: "新建空间" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("输入便于识别的名称").fill("备份空间");
  const alias = dialog.getByPlaceholder(/填写部署别名/);
  await alias.fill("https://bad.test");
  await dialog.getByPlaceholder(/说明原因/).fill(reason);
  const save = dialog.getByRole("button", { name: "保存" });
  await expect(save).toBeDisabled();
  await alias.fill("backup");
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(writes[0]).toEqual({
    method: "POST",
    url: api + "/storages",
    key: expect.stringMatching(/^[a-f0-9-]{36}$/),
    body: { name: "备份空间", configRef: "backup", driver: "MINIO", reason },
  });
  await page.getByRole("button", { name: "编辑" }).click();
  await dialog.getByPlaceholder("留空跟随站点上限").fill("");
  await dialog.getByPlaceholder(/说明原因/).fill(reason);
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(writes[1]).toMatchObject({
    method: "PATCH",
    url: api + "/storages/default",
    body: { expectedVersion: "7", quotaBytes: null, reason },
  });
  expect(writes[1].key).not.toEqual(writes[0].key);
  await page.getByRole("button", { name: "编辑" }).click();
  await revoke();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "新建空间" })).toHaveCount(0);
  expect(writes).toHaveLength(2);
});

test("窄屏深色下校验预留，配额写入响应丢失后只查原单", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { writes, checks } = await open(page, "lost");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.getByRole("button", { name: "配额", exact: true }).click();
  await expect(page.getByText("平台自用", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "调整" }).click();
  const dialog = page.getByRole("dialog", { name: "平台自用配额" });
  await dialog.getByPlaceholder(/说明原因/).fill(reason);
  const limit = dialog.getByPlaceholder("输入非负整数字节数");
  await limit.fill("49");
  await limit.blur();
  await expect(dialog.getByText("上限低于已用与预留之和")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "保存" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("quota-dark.png"), animations: "disabled" });
  await limit.fill("100");
  await limit.blur();
  await dialog.getByRole("button", { name: "保存" }).click();
  await dialog.getByRole("button", { name: "核对结果" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([
    {
      method: "PUT",
      url: api + "/storages/default/quota",
      key: expect.stringMatching(/^[a-f0-9-]{36}$/),
      body: { expectedVersion: "3", limitBytes: 100, reason },
    },
  ]);
  expect(checks).toEqual(["/api/file/v1/operations/" + writes[0].key]);
});

test("关闭未决配额后可按原操作号核对，其他表单不复用该操作", async ({ page }) => {
  const { writes, checks } = await open(page, "lost");
  await page.getByRole("button", { name: "配额", exact: true }).click();
  await page.getByRole("button", { name: "调整" }).click();
  const dialog = page.getByRole("dialog", { name: "平台自用配额" });
  await dialog.getByPlaceholder(/说明原因/).fill(reason);
  await dialog.getByPlaceholder("输入非负整数字节数").fill("120");
  await dialog.getByRole("button", { name: "保存" }).click();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "配额", exact: true }).click();
  await page.getByRole("button", { name: "调整" }).click();
  await expect(dialog.getByRole("button", { name: "保存" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "核对结果" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "取消" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "核对结果" }).click();
  await expect(page.getByText(/待核对操作号/)).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(checks).toEqual(["/api/file/v1/operations/" + writes[0].key]);
});

test("按授权组织筛选，首次配额用版本零和当前组织 ID", async ({ page }) => {
  const { writes } = await open(page, "tenant");
  await page.getByRole("button", { name: "配额", exact: true }).click();
  await page.getByRole("dialog").getByRole("combobox").click();
  await page.getByRole("option", { name: "测试组织" }).click();
  await page.getByRole("button", { name: "设置所选组织配额" }).click();
  const dialog = page.getByRole("dialog", { name: "组织配额 · 42" });
  await dialog.getByPlaceholder("输入非负整数字节数").fill("0");
  await dialog.getByPlaceholder(/说明原因/).fill(reason);
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([
    {
      url: api + "/storages/default/quota",
      method: "PUT",
      key: expect.stringMatching(/^[a-f0-9-]{36}$/),
      body: { tenantId: "42", expectedVersion: "0", limitBytes: 0, reason },
    },
  ]);
});

test("关闭扩展时仅显示原有空间列表", async ({ page }) => {
  const { writes } = await open(page, "off");
  await expect(page.getByRole("button", { name: /新建空间|编辑|配额/ })).toHaveCount(0);
  expect(writes).toHaveLength(0);
});

for (const mode of ["conflict", "full"] as const) {
  test("配额拒绝后按原键查单，不重放 · " + mode, async ({ page }) => {
    const { writes, checks } = await open(page, mode);
    await page.getByRole("button", { name: "配额", exact: true }).click();
    await page.getByRole("button", { name: "调整" }).click();
    const dialog = page.getByRole("dialog", { name: "平台自用配额" });
    await dialog.getByPlaceholder(/说明原因/).fill(reason);
    await dialog.getByPlaceholder("输入非负整数字节数").fill("128");
    await dialog.getByRole("button", { name: "保存" }).click();
    await dialog.getByRole("button", { name: "核对结果" }).click();
    await expect(dialog.getByRole("button", { name: "保存" })).toBeVisible();
    expect(writes).toHaveLength(1);
    expect(checks).toEqual(["/api/file/v1/operations/" + writes[0].key]);
  });
}

test("迁移回包丢失后原单追踪，持续排队不报完成，冲突保留源文件", async ({ page }) => {
  const { writes, checks } = await open(page, "migration");
  await page.getByRole("button", { name: "迁移", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByText("选择同一受管端点的可写空间").click();
  await page.getByRole("option", { name: "备用空间" }).click();
  await d.getByPlaceholder("说明迁移原因").fill(reason);
  await d.getByRole("button", { name: "提交迁移" }).click();
  await d.getByRole("button", { name: "核对结果" }).click();
  await expect(page.getByText("已排队，等待复制")).toBeVisible();
  await expect(page.getByText("迁移已完成")).toHaveCount(0);
  await expect(page.getByText(/冲突文件保留/)).toBeVisible({ timeout: 11000 });
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toEqual({ expectedVersion: "7", targetStorageId: "dest", reason });
  expect(checks).toEqual(["/api/file/v1/operations/" + writes[0].key]);
});
