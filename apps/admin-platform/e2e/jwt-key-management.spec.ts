import { expect, test, type Page } from "@playwright/test";

const api = "/api/auth/platform/jwt-keys";
const path = "/security/jwt-keys";
const kid = "f2a9e992-1995-41a8-b609-c68c7caf60b6";
const next = "7a3e38b1-dc5b-45a6-a1bb-0f2a7a8e14dc";

async function openPage(page: Page, mode: "rotate" | "revoke" | "unmanaged" | "read" | "direct") {
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();
  const writes: Array<{ body: Record<string, string>; origin?: string; method: string }> = [];
  const lookups: string[] = [];
  let reads = 0;
  const actionCodes = (mode === "read" ? ["read"] : ["read", "rotate", "revoke"]).map(
    (action) => "platform-security:jwt-key:" + action,
  );
  const keys = [
    { kid, status: "SIGNING", expiresAt, retireAfter: expiresAt },
    { kid: next, status: "PREPARED", expiresAt: null, retireAfter: null },
    { kid: "previous", status: "VERIFY", expiresAt, retireAfter: expiresAt },
  ];
  const operations: Record<string, string | null>[] = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    const send = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        json: { code: status === 200 ? "S0200" : "ObjectNotFound", message: "", data },
      });
    if (url.endsWith("/auth/me"))
      return send({
        appId: "platform-admin",
        domain: "PLATFORM",
        tenantId: null,
        userId: 1,
        clientId: "in-bff-platform",
        contextVersion: "fixture-v1",
        expiresAt,
      });
    if (url.endsWith("/bootstrap"))
      return send({
        context: { domain: "PLATFORM", accountId: "1", memberId: "101", tenantId: null },
        profile: { memberId: "101", displayName: "测试人员" },
        applications: [{ id: "1", code: "platform-security", name: "安全中心" }],
        menus: [
          {
            id: "1",
            applicationId: "1",
            name: "安全中心",
            kind: "DIRECTORY",
            path: "/security",
            viewPath: "layout.main",
            routeName: "security.root",
            children: [
              {
                id: "2",
                applicationId: "1",
                name: "JWT 密钥管理",
                kind: "PAGE",
                path,
                viewPath: "security.jwt.keys",
                routeName: "security.jwt.keys",
                children: [],
              },
            ],
          },
        ],
        actionCodes,
        version: "1",
        expiresAt,
      });
    if (url.endsWith("/capabilities")) return send({ actionCodes, version: "1", expiresAt });
    if (url === api) {
      reads++;
      if (mode === "direct")
        return send({ managed: false, mode: "DIRECT", keys: keys.slice(0, 1), operations });
      if (mode === "unmanaged")
        return send({ managed: false, mode: "READ_ONLY", keys, operations });
      return send({ managed: true, keys, operations });
    }
    if (url === api + "/rotate" || url === api + "/revoke") {
      const body: Record<string, string> = request.postDataJSON();
      writes.push({
        body,
        origin: (await request.headerValue("origin")) ?? undefined,
        method: request.method(),
      });
      const action = url === api + "/rotate" ? "rotate" : "revoke";
      operations.unshift({
        requestId: body.requestId!,
        action,
        mode: mode === "direct" ? "DIRECT" : "APPROVAL",
        kid: body.kid!,
        targetKid: action === "rotate" ? next : null,
        status: mode === "direct" ? (action === "rotate" ? "APPLIED" : "REPLACING") : "PENDING",
        requestedAt: new Date().toISOString(),
        expiresAt,
      });
      if (mode === "revoke") return route.abort("failed");
      return send(operations[0]);
    }
    if (url.startsWith(api + "/operations/")) {
      lookups.push(request.method() + " " + url);
      if (mode === "revoke" && lookups.length === 1) return send(null, 404);
      const ticket = operations.find((item) => url === api + "/operations/" + item.requestId);
      if (!ticket) return send(null, 404);
      ticket.status = "APPLIED";
      if (mode === "direct") ticket.targetKid = next;
      return send(ticket);
    }
    return send(null, 404);
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "JWT 密钥管理" })).toBeVisible();
  await expect(page.getByText(kid, { exact: true })).toBeVisible();
  return { writes, lookups, reads: () => reads };
}

test("签批模式主动轮换只登记工单，本站执行与集群回执分开展示", async ({ page }) => {
  const { writes, lookups } = await openPage(page, "rotate");
  await page.getByRole("button", { name: "主动轮换" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("  到期前轮换  ");
  await dialog.getByRole("button", { name: "提交轮换申请" }).click();
  await expect(dialog.getByText("待签批或执行")).toBeVisible();
  await expect(dialog.getByText(next, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "最近申请（1 项待处理）", includeHidden: true }),
  ).toHaveAttribute("aria-selected", "true");
  expect(writes).toHaveLength(1);
  const [{ body, origin, method }] = writes;
  expect(method).toBe("POST");
  expect(origin).toBe(new URL(page.url()).origin);
  expect(body).toEqual({
    requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
    kid,
    reason: "到期前轮换",
  });
  await dialog.getByRole("button", { name: "查询进度" }).click();
  await expect(dialog.getByText(/请核对签发端回执/)).toBeVisible();
  expect(lookups).toEqual(["GET " + api + "/operations/" + body.requestId]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tab", { name: "最近申请", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tabpanel").getByText("本站已执行")).toBeVisible();
  await page.getByRole("button", { name: "查看工单" }).click();
  await expect(dialog.getByText(body.requestId!, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "密钥版本" }).click();
  await page.getByRole("button", { name: "吊销", exact: true }).click();
  await expect(dialog.getByText(/仅吊销该历史版本/)).toBeVisible();
  await dialog.getByRole("button", { name: "取消" }).click();
  expect(writes).toHaveLength(1);
});

test("窄屏深色模式下紧急吊销，断线和首次查询 404 后仅查询原工单", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("vueuse-color-scheme", "dark"));
  const { writes, lookups } = await openPage(page, "revoke");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "紧急吊销" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/吊销不可撤销/)).toBeVisible();
  await dialog.getByRole("textbox").first().fill("泄露风险");
  const submit = dialog.getByRole("button", { name: "提交吊销申请" });
  await expect(submit).toBeDisabled();
  await dialog.getByRole("textbox").last().fill("确认吊销");
  await submit.click();
  await expect(page.getByText(/暂未找到原工单/)).toBeVisible();
  await page.getByRole("tab", { name: "最近申请" }).click();
  await expect(page.getByText(/暂未找到原工单/)).toBeVisible();
  const requestId = writes[0]!.body.requestId;
  expect(writes[0]!.body).toEqual({ requestId, kid, reason: "泄露风险", confirmation: "确认吊销" });
  await page.getByRole("button", { name: "查询原工单" }).click();
  await expect(dialog.getByText("本站已执行", { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(lookups).toEqual(Array(2).fill("GET " + api + "/operations/" + requestId));
});

test("强制签批未接入时解释只读原因，授权操作置灰，页签复用清单", async ({ page }) => {
  const { writes, reads } = await openPage(page, "unmanaged");
  await expect(page.getByText("仅查看")).toBeVisible();
  await expect(page.getByText(/本站要求独立签批，尚未接入签发端/)).toBeVisible();
  await expect(page.getByRole("button", { name: "主动轮换" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "紧急吊销" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "吊销", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "如何更换密钥" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/请联系运维人员/)).toBeVisible();
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const versions = page.getByRole("tab", { name: "密钥版本" });
  await expect(versions).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("暂无轮换或吊销申请")).toHaveCount(0);
  await versions.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "最近申请" })).toBeFocused();
  await expect(page.getByText("暂无轮换或吊销申请")).toBeVisible();
  await expect(page.getByText(kid)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "查看密钥版本" })).toBeInViewport();
  await page.getByRole("button", { name: "查看密钥版本" }).click();
  await expect(page.getByText(kid)).toBeVisible();
  expect(reads()).toBe(1);
  expect(writes).toHaveLength(0);
});

test("仅有读取权限时不展示写操作，刷新保留当前页签", async ({ page }) => {
  const { writes, reads } = await openPage(page, "read");
  await expect(page.getByText("独立签批", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /吊销|轮换/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "最近申请" }).click();
  await page.getByRole("button", { name: "刷新", exact: true }).click();
  await expect.poll(reads).toBe(2);
  await expect(page.getByRole("tabpanel", { name: "最近申请" })).toBeVisible();
  expect(writes).toHaveLength(0);
});

async function submitDirect(page: Page, button: "主动轮换" | "紧急吊销") {
  const confirmation = button === "主动轮换" ? "确认轮换" : "确认吊销";
  const submit = button === "主动轮换" ? "立即轮换" : "立即吊销";
  const { writes, lookups } = await openPage(page, "direct");
  await expect(page.getByText("直接执行", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "如何更换密钥" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/只有一把签名密钥/)).toBeVisible();
  await dialog.getByRole("button", { name: "知道了" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: button }).click();
  await expect(dialog.getByText(/确认后立即执行/)).toBeVisible();
  const confirm = dialog.getByRole("button", { name: submit });
  await dialog.getByRole("textbox").first().fill("  核实操作  ");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").last().fill(confirmation);
  await confirm.click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]!.body).toEqual({
    requestId: expect.any(String),
    kid,
    mode: "DIRECT",
    expectedStatus: "SIGNING",
    reason: "核实操作",
    confirmation,
  });
  return { dialog, writes, lookups };
}

test("仅一把密钥时直接轮换，显示新的签名密钥", async ({ page }) => {
  const { dialog, writes, lookups } = await submitDirect(page, "主动轮换");
  await expect(dialog.getByText(/轮换已完成/)).toBeVisible();
  await expect(dialog.getByText(next, { exact: true })).toBeVisible();
  await expect(dialog.getByText(/签发端|申请截止/)).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(lookups).toHaveLength(0);
});

test("窄屏仅一把密钥时直接紧急吊销，补钥时仅查询原单", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { dialog, writes, lookups } = await submitDirect(page, "紧急吊销");
  await expect(dialog.getByText(/无需重复吊销/)).toBeVisible();
  await dialog.getByRole("button", { name: "查询进度" }).click();
  await expect(dialog.getByText("本站已执行", { exact: true })).toBeVisible();
  await expect(dialog.getByText(next, { exact: true })).toBeVisible();
  await expect(dialog.getByText(/签发端|申请截止/)).toHaveCount(0);
  expect(lookups).toEqual(["GET " + api + "/operations/" + writes[0]!.body.requestId]);
  expect(writes).toHaveLength(1);
});
