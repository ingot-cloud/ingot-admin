// 仅限隔离新库。实际登录与路由，不替换菜单、能力、文件响应或会话。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { chromium } from "@playwright/test";

function fixture(path) {
  assert.ok(path && !(statSync(path).mode & 0o077), "临时夹具须为仅本人可读");
  return JSON.parse(readFileSync(path, "utf8"));
}
const { username, password } = fixture(process.env.FC3_LOGIN_FILE);
const expected = fixture(process.env.FC3_AVATARS);
assert.equal(Object.keys(expected).length, 51);
const origin = "https://127.0.0.1:19503";
const browser = await chromium.launch({ channel: process.env.FC1_BROWSER || "chrome" });
try {
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 1680, height: 5200 },
  });
  page.setDefaultTimeout(12000);
  await page.goto(origin);
  await page.locator('input[type="text"]').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "登录" }).first().click();
  await page.getByText("系统设置", { exact: true }).first().waitFor({ state: "attached" });
  for (const [route, api] of [
    ["files", "files"],
    ["file-policies", "policies"],
    ["file-storages", "storages"],
    ["file-trash", "trash"],
    ["file-audits", "audits"],
  ]) {
    const result = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/file/v1/platform/" + api,
    );
    await page.goto(origin + "/platform/settings/" + route);
    const response = await result;
    assert.ok(response.ok(), route);
    assert.equal((await response.json()).code, "S0200");
    await page.waitForLoadState("networkidle");
    assert.equal(new URL(page.url()).pathname, "/platform/settings/" + route);
    console.log(route, "OK");
  }
  await page.goto(origin + "/member/users");
  await page.waitForLoadState("networkidle");
  const batches = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.endsWith("/thumbnails/batch")) batches.push(r);
  });
  // 常规页面最多 50 行。仅在隔离站点的测试构建开放 100 行选项时验证 51。
  const cases = [[20, 50, 50]];
  if (process.env.FC3_PAGE_100 === "1") cases.push([50, 100, 51]);
  for (const [from, to, count] of cases) {
    batches.length = 0;
    const label = (n) => page.getByText(n + "条/页", { exact: true });
    await label(from).first().click();
    const listed = page.waitForResponse((r) =>
      new URL(r.url()).pathname.endsWith("/member/user/page"),
    );
    await label(to).last().click();
    const records = (await (await listed).json()).data.records;
    assert.equal(records.length, count);
    await page.waitForFunction(
      (n) =>
        [...document.querySelectorAll('tbody img[src^="blob:"]')].filter(
          (el) => el.complete && el.naturalWidth,
        ).length >= n,
      count,
    );
    const refs = new Map(records.map((r) => [r.avatar.refId, r]));
    assert.equal(refs.size, count);
    const sizes = [];
    for (const response of batches) {
      assert.ok(response.ok());
      const request = response.request().postDataJSON();
      sizes.push(request.refIds.length);
      const form = await new Response(await response.body(), {
        headers: { "content-type": response.headers()["content-type"] },
      }).formData();
      const items = JSON.parse(form.get("manifest")).items;
      assert.deepEqual(
        items.map((i) => i.refId),
        request.refIds,
      );
      assert.equal(new Set(items.map((i) => i.part)).size, items.length);
      assert.equal([...form.keys()].length, items.length + 1);
      for (const i of items) {
        const row = refs.get(i.refId);
        assert.ok(row && i.status === "OK");
        const entry = expected[row.id];
        assert.equal(entry.name, row.nickname);
        assert.equal(entry.refId, i.refId);
        assert.equal(entry.version, i.version);
        const file = form.get(i.part);
        assert.equal(file.type, "image/png");
        assert.equal(file.size, i.bytes);
        assert.equal(
          createHash("sha256")
            .update(new Uint8Array(await file.arrayBuffer()))
            .digest("hex"),
          entry.sha256,
        );
        refs.delete(i.refId);
      }
    }
    assert.deepEqual(
      sizes.sort((a, b) => b - a),
      count === 50 ? [50] : [50, 1],
    );
    assert.equal(refs.size, 0);
    console.log(JSON.stringify({ count, sizes }));
  }
} finally {
  await browser.close();
}
