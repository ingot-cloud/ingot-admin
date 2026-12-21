// P3-05 默认 B 路径，仅用于隔离的本机双站点。首屏 50 名租户成员应有不同的真实头像。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { chromium } from "@playwright/test";

const path = process.env.FC1_LOGIN_FILE;
assert.ok(path && !(statSync(path).mode & 0o077), "需独立的受限测试账号文件");
const { username, password } = JSON.parse(readFileSync(path, "utf8"));
const pages = Number(process.env.FC1_AVATAR_PAGES ?? "1");
assert.ok([1, 4].includes(pages), "仅支持单页或四页真实头像复核");
const browser = await chromium.launch({ channel: process.env.FC1_BROWSER || "chrome" });

try {
  for (const platform of [true, false]) {
    const host =
      process.env.FC1_DUAL_SITE === "1"
        ? platform
          ? "platform.localhost"
          : "tenant.localhost"
        : "127.0.0.1";
    const origin = "https://" + host + ":" + (platform ? 19503 : 19504);
    const page = await browser.newPage({
      ignoreHTTPSErrors: true,
      viewport: { width: 1680, height: 5200 },
    });
    page.setDefaultTimeout(12000);
    let verifiedRequest;
    let confirmations = 0;
    let pending = false;
    let checked = false;
    const filePath = platform
      ? "/api/file/v1/platform/files"
      : "/api/file/v1/operations/" + crypto.randomUUID();
    // 只暂停真正的首次 me。用同一浏览器的实际 Cookie 和指纹发文件请求，不伪造登录态。
    await page.route("**/api/bff/auth/me", async (route) => {
      confirmations++;
      const headers = await route.request().allHeaders();
      if (!pending && headers.cookie?.includes("_SESSION=")) {
        pending = true;
        const result = await page.request.get(origin + filePath, {
          headers: {
            "In-Ca-Sig": headers["in-ca-sig"],
            ...(platform ? {} : { "In-Bff-Context-Version": "0000000000000000000000" }),
          },
          maxRedirects: 0,
        });
        assert.equal(result.status(), 401);
        assert.equal((await result.json()).code, "IdentityInvalid");
        checked = true;
      }
      await route.continue();
    });
    await page.goto(origin);
    await page.locator('input[type="text"]').first().fill(username);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: "登录" }).first().click();
    await page
      .getByText(platform ? "系统设置" : "成员", { exact: true })
      .last()
      .waitFor({ state: "attached" });
    assert.ok(checked);
    if (platform) {
      for (const [route, api] of [
        ["files", "files"],
        ["file-policies", "policies"],
        ["file-storages", "storages"],
        ["file-trash", "trash"],
        ["file-audits", "audits"],
      ]) {
        const response = page.waitForResponse(
          (r) => new URL(r.url()).pathname === "/api/file/v1/platform/" + api,
        );
        await page.goto(origin + "/platform/settings/" + route);
        const result = await response;
        assert.equal(result.status(), 200);
        assert.equal((await result.json()).code, "S0200");
        if (api === "files") verifiedRequest = result.request();
      }
    } else {
      const path = "/api/file/v1/thumbnails/batch";
      // 页头或组织头像也会请求同一接口。等首屏成员完成后再建立翻页计数窗口。
      const batch = page.waitForResponse(
        (r) => r.url().endsWith(path) && r.request().postDataJSON().refIds.length === 20,
      );
      await page.getByText("成员", { exact: true }).last().click();
      const result = await batch;
      assert.equal(result.status(), 200);
      assert.equal(result.request().headers()["in-avatar-context"], undefined);
      assert.match(result.headers()["content-type"], /^multipart\/form-data/);
      const renderedCount = (count) =>
        page.waitForFunction((expected) => {
          const images = [...document.querySelectorAll(".member-name img")];
          return (
            images.length === expected &&
            new Set(images.map((img) => img.src)).size === expected &&
            images.every((img) => img.src.startsWith("blob:") && img.naturalWidth > 0)
          );
        }, count);
      await renderedCount(20);
      await page.waitForLoadState("networkidle");
      const before = confirmations;
      const size = (n) => page.getByText(n + "条/页", { exact: true });
      const batches = [];
      let listRequests = 0;
      page.on("request", (r) => {
        if (new URL(r.url()).pathname === "/api/iam/v1/tenant/members") listRequests++;
        if (r.url().endsWith(path)) batches.push(r.postDataJSON().refIds);
      });
      // 故意让旧页跨过两个绘制帧，防止本机快速返回掩盖旧 20 行重复授权。
      let requestsBeforeRelease;
      await page.route("**/api/iam/v1/tenant/members?*", async (route) => {
        if (new URL(route.request().url()).searchParams.get("pageSize") === "50") {
          await page.evaluate(
            () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
          );
          requestsBeforeRelease = batches.length;
        }
        await route.continue();
      });
      const visited = new Set();
      const digests = new Set();
      await page.evaluate(() => {
        window.fc1Prior = new Set(
          [...document.querySelectorAll(".member-name img")].map((el) => el.src),
        );
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = (url) => {
          revoke(url);
          window.fc1Prior.delete(url);
        };
      });
      for (let index = 1; index <= pages; index++) {
        batches.length = 0;
        listRequests = 0;
        requestsBeforeRelease = undefined;
        if (index === 1) await size(20).first().click();
        const members = page.waitForResponse((r) => {
          const url = new URL(r.url());
          return (
            url.pathname === "/api/iam/v1/tenant/members" &&
            url.searchParams.get("pageSize") === "50"
          );
        });
        const more = page.waitForResponse((r) => r.url().endsWith(path));
        await page.evaluate(() => {
          performance.clearResourceTimings();
          if (window.avatarLoads) {
            window.avatarLoads.length = 0;
            return;
          }
          window.avatarLoads = [];
          document.addEventListener(
            "load",
            ({ target }) => {
              if (
                target instanceof HTMLImageElement &&
                target.matches(".member-name img") &&
                target.src.startsWith("blob:") &&
                target.naturalWidth > 0
              ) {
                window.avatarLoads.push(performance.now());
              }
            },
            true,
          );
        });
        if (index === 1) await size(50).last().click();
        else
          await page
            .locator(".in-table__pagination .el-pager")
            .getByText(String(index), { exact: true })
            .click();
        const [listResponse, response] = await Promise.all([members, more]);
        assert.equal(Number(new URL(listResponse.url()).searchParams.get("page") ?? "1"), index);
        assert.equal(listResponse.request().method(), "GET");
        assert.equal(listResponse.status(), 200);
        assert.equal(response.request().method(), "POST");
        assert.equal(new URL(response.url()).origin, origin);
        for (const header of ["in-avatar-context-request", "in-avatar-context"]) {
          assert.equal(listResponse.request().headers()[header], undefined);
          assert.equal(listResponse.headers()[header], undefined);
          assert.equal(response.request().headers()[header], undefined);
          assert.equal(response.headers()[header], undefined);
        }
        verifiedRequest = response.request();
        assert.equal(response.status(), 200);
        await renderedCount(50);
        await page.waitForLoadState("networkidle");
        assert.equal(listRequests, 1, "翻页只能读取一次真实成员列表");
        assert.equal(requestsBeforeRelease, 0, "新列表返回前禁止请求旧页头像");
        assert.deepEqual(
          batches.map((group) => group.length),
          [50],
          "翻页只能授权一次",
        );
        const ids = batches.flat();
        const records = (await listResponse.json()).data.items;
        assert.deepEqual(new Set(ids), new Set(records.map((item) => item.record.avatar.refId)));
        const multipart = await new Response(await response.body(), {
          headers: { "content-type": response.headers()["content-type"] },
        }).formData();
        const manifest = JSON.parse(multipart.get("manifest"));
        assert.equal(manifest.size, "SMALL");
        assert.deepEqual(
          manifest.items.map((item) => item.refId),
          ids,
        );
        assert.equal([...multipart.keys()].length, 51);
        const expected = new Map();
        for (const { record } of records) {
          const item = manifest.items.find((row) => row.refId === record.avatar.refId);
          assert.equal(item.status, "OK");
          assert.equal(item.version, record.avatar.version);
          const file = multipart.get(item.part);
          assert.equal(file.type, "image/png");
          assert.equal(file.size, item.bytes);
          expected.set(
            record.displayName,
            createHash("sha256")
              .update(new Uint8Array(await file.arrayBuffer()))
              .digest("hex"),
          );
        }
        assert.equal(expected.size, 50, "测试成员显示名必须唯一");
        assert.equal(new Set(expected.values()).size, 50, "测试头像内容必须各不相同");
        const rendered = await page.evaluate(() =>
          Promise.all(
            [...document.querySelectorAll(".member-name img")].map(async (el) => {
              await el.decode();
              if (!el.src.startsWith("blob:") || !el.naturalWidth) throw new Error("头像未解码");
              const bytes = await (await fetch(el.src)).arrayBuffer();
              const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
              return [
                el.closest(".member-name").innerText.trim(),
                [...digest].map((n) => n.toString(16).padStart(2, "0")).join(""),
              ];
            }),
          ),
        );
        assert.equal(rendered.length, 50);
        assert.deepEqual(new Map(rendered), expected);
        assert.equal(batches.length, 1);
        assert.equal(ids.length, 50);
        assert.equal(new Set(ids).size, 50);
        for (const id of ids) visited.add(id);
        for (const digest of expected.values()) digests.add(digest);
        assert.equal(visited.size, 50 * index, "分页重复引用");
        assert.equal(digests.size, 50 * index, "分页图片内容重复");
        const released = await page.evaluate(() => {
          const remaining = window.fc1Prior.size;
          window.fc1Prior = new Set(
            [...document.querySelectorAll(".member-name img")].map((el) => el.src),
          );
          return remaining;
        });
        assert.equal(released, 0, "上页头像对象 URL 未释放");
        assert.equal(confirmations, before);
        const timings = await page.evaluate((url) => {
          const [entry] = performance.getEntriesByName(url, "resource");
          if (!entry || window.avatarLoads.length !== 50) throw new Error("成员页或头像计时不完整");
          return window.avatarLoads.map((at) => Math.round(at - entry.responseEnd));
        }, listResponse.url());
        assert.ok(timings[0] >= 0);
        console.log("列表收完至首图、末图加载完成（ms）", timings[0], timings.at(-1));
        console.log(
          "头像切页核对",
          JSON.stringify({
            page: index,
            members: listRequests,
            batches: batches.length,
            items: ids.length,
            unique: visited.size,
            firstMs: timings[0],
            lastMs: timings.at(-1),
            remaining: released,
          }),
        );
        console.log(
          "真实 50 张头像已渲染，切页新增请求批次",
          batches.map((batch) => batch.length),
        );
      }
    }
    console.log(platform ? "平台交付与五个治理页面通过" : "租户交付与真实成员头像通过");
    // 使用单独上下文重放原请求，避免浏览器注销时清除 Cookie 导致假阳性。
    assert.ok(verifiedRequest);
    const original = verifiedRequest;
    const headers = Object.fromEntries(
      Object.entries(await original.allHeaders()).filter(([key]) => !key.startsWith(":")),
    );
    assert.ok(headers.cookie);
    const replay = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const read = () =>
        replay.request.fetch(original.url(), {
          method: original.method(),
          headers,
          data: original.postDataBuffer() ?? undefined,
          maxRedirects: 0,
        });
      assert.equal((await read()).status(), 200);
      await page.locator(".in-user-dropdown").click();
      await page.getByRole("menuitem", { name: "退出登录" }).click();
      await page.locator("#login-username").waitFor();
      if (!platform) {
        const remaining = await page.evaluate(() => window.fc1Prior?.size ?? null);
        if (remaining !== null) assert.equal(remaining, 0, "退出后头像对象 URL 未释放");
        console.log("退出后头像对象 URL", remaining === null ? "原文档已销毁" : remaining);
      }
      const denied = await read();
      assert.equal(denied.status(), 401);
      assert.equal((await denied.json()).code, "IdentityInvalid");
      console.log(platform ? "平台退出后重放拒绝" : "租户退出后重放整批拒绝");
    } finally {
      await replay.close();
    }
    await page.close();
  }
} finally {
  await browser.close();
}
