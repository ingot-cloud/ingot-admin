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

async function openAudit(page: Page, policy: boolean) {
  const reads: URL[] = [];
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    reads.push(url);
    const data =
      url.pathname === "/api/file/v1/platform/audits"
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
  await expect(page.getByText("在线永久保留")).toBeVisible();
  const requests = () => reads.filter((u) => u.pathname === "/api/file/v1/platform/audits");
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
