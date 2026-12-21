// 仅用于独立本机站点。登录、业务查询、图片解码均由正式宿主执行。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { chromium } from "@playwright/test";

const origin = process.argv[2];
assert.ok(["https://tenant.localhost:19504", "https://127.0.0.1:19504"].includes(origin));
const fixture = process.env.FC2_LOGIN_FILE;
assert.ok(fixture && !(statSync(fixture).mode & 0o077), "请提供仅当前用户可读的临时账号文件");
const { username, password, tenantName } = JSON.parse(readFileSync(fixture, "utf8"));
const avatarFile = process.env.FC2_AVATARS;
assert.ok(avatarFile && !(statSync(avatarFile).mode & 0o077), "需要独立准备的成员头像映射");
const fixtures = JSON.parse(readFileSync(avatarFile, "utf8"));
const repetitions = Number(process.argv[3] ?? 1);
assert.ok(Number.isInteger(repetitions) && repetitions >= 1 && repetitions <= 100);
const browser = await chromium.launch({
  channel: process.env.FC1_BROWSER || "chrome",
  args: ["--host-resolver-rules=MAP tenant.localhost 127.0.0.1"],
});
try {
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 1680, height: 5200 },
  });
  page.setDefaultTimeout(15000);
  const resources = process.env.FC2_RESOURCES === "1";
  const cdp = resources ? await page.context().newCDPSession(page) : null;
  if (resources) {
    await page.addInitScript(() => {
      const create = URL.createObjectURL.bind(URL);
      const revoke = URL.revokeObjectURL.bind(URL);
      const urls = new Set();
      URL.createObjectURL = (blob) => {
        const url = create(blob);
        urls.add(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        revoke(url);
        urls.delete(url);
      };
      window.liveUrlCount = () => urls.size;
    });
  }
  async function sampleResources(rows, round) {
    // 避免测量脚本自身长期持有已卸载的图片元素。
    await page.evaluate(() => {
      window.samples = [];
    });
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const { nodes } = await cdp.send("Memory.getDOMCounters");
    const urls = await page.evaluate(() => window.liveUrlCount());
    console.log(JSON.stringify({ rows, round, urls, heapBytes: usedSize, nodes }));
    return urls;
  }
  // 以浏览器收完列表响应为起点，用两次绘制回调确认可见状态。排除顶栏头像。
  await page.addInitScript(() => {
    window.samples = [];
    document.addEventListener(
      "load",
      (event) => {
        const el = event.target;
        if (!(el instanceof HTMLImageElement) || !el.src.startsWith("blob:")) return;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const rect = el.getBoundingClientRect();
            if (
              !el.isConnected ||
              !el.complete ||
              !el.naturalWidth ||
              !el.checkVisibility() ||
              rect.top < 0 ||
              rect.bottom > innerHeight ||
              rect.left < 0 ||
              rect.right > innerWidth
            )
              return;
            window.samples.push({ el, time: performance.now(), src: el.src });
          }),
        );
      },
      true,
    );
  });
  const batches = [];
  let verifiedBatch;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/thumbnails/batch")) {
      batches.push(request.postDataJSON());
    }
  });
  await page.goto(origin + "/");
  await page.locator('input[type="text"]').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "登录" }).first().click();
  if (tenantName) await page.getByText(tenantName, { exact: true }).first().click();
  await page.getByText("成员", { exact: true }).last().click();
  const select = async (from, to) => {
    const label = (n) => page.getByText(n + "条/页", { exact: true });
    await label(from).first().click();
    const response = page.waitForResponse((r) => {
      const url = new URL(r.url());
      return (
        url.pathname.endsWith("/tenant/members") && url.searchParams.get("pageSize") === String(to)
      );
    });
    await label(to).last().click();
    const result = await response;
    assert.ok(result.ok());
    return (await result.json()).data.items.map((item) => item.record);
  };
  // SPA 的 networkidle 可能仍来自上一页。等首屏 20 行真正完成绘制后再清零，
  // 以免把首次加载的 20 项响应当作切换至 50 条后的批次。
  const firstPageReady = async () => {
    await page.getByText("20条/页", { exact: true }).first().waitFor();
    await page.waitForFunction(() => {
      const rows = document.querySelectorAll(".member-name");
      return (
        rows.length === 20 &&
        [...rows].every((row) =>
          window.samples.some(({ el, src }) => row.contains(el) && el.src === src),
        )
      );
    });
    await page.waitForLoadState("networkidle");
  };
  let initial;
  if (resources) {
    await firstPageReady();
    initial = await sampleResources(20, 0);
    assert.ok(initial >= 20, "专用夹具首屏须有 20 张头像");
  }
  for (let i = 0; i < repetitions; i++) {
    await firstPageReady();
    await page.evaluate(() => {
      window.samples = [];
      performance.clearResourceTimings();
    });
    batches.length = 0;
    const batchResponse = page.waitForResponse((r) =>
      new URL(r.url()).pathname.endsWith("/thumbnails/batch"),
    );
    const members = await select(20, 50);
    const ids = members.map((r) => r.avatar.refId);
    assert.equal(new Set(members.map((r) => r.displayName)).size, 50, "合成成员姓名必须唯一");
    const response = await batchResponse;
    if (process.env.FC3_VERIFY_LOGOUT === "1") verifiedBatch = response.request();
    assert.ok(response.ok());
    const form = await new Response(await response.body(), {
      headers: { "content-type": response.headers()["content-type"] },
    }).formData();
    const manifest = JSON.parse(form.get("manifest"));
    assert.equal(manifest.size, "SMALL");
    assert.equal(manifest.items.length, 50);
    assert.deepEqual(
      manifest.items.map((item) => item.refId),
      batches[0].refIds,
    );
    assert.equal(Array.from(form.keys()).length, 51);
    assert.equal(new Set(manifest.items.map((i) => i.part)).size, 50);
    const expected = new Map();
    for (const member of members) {
      const entry = fixtures[member.id];
      assert.ok(entry);
      assert.equal(member.displayName, entry.name);
      assert.equal(member.avatar.refId, entry.refId);
      assert.equal(member.avatar.version, entry.version);
      const item = manifest.items.find((v) => v.refId === entry.refId);
      assert.equal(item.status, "OK");
      assert.equal(item.version, entry.version);
      const file = form.get(item.part);
      assert.equal(file.size, item.bytes);
      assert.equal(file.type, item.contentType);
      assert.equal(file.type, "image/png");
      assert.equal(
        createHash("sha256")
          .update(new Uint8Array(await file.arrayBuffer()))
          .digest("hex"),
        entry.sha256,
      );
      expected.set(entry.name, entry.pixel.join(","));
    }
    assert.equal(new Set(ids).size, 50);
    await page.waitForFunction(
      () =>
        new Set(
          window.samples.filter((r) => r.el.isConnected && r.src === r.el.src).map((r) => r.src),
        ).size >= 50,
    );
    const report = await page.evaluate(() => {
      const listed = performance
        .getEntriesByType("resource")
        .filter((entry) => {
          const url = new URL(entry.name);
          return (
            url.pathname.endsWith("/tenant/members") && url.searchParams.get("pageSize") === "50"
          );
        })
        .at(-1);
      const shown = window.samples.filter(
        (r) => r.el.isConnected && r.src === r.el.src && r.time >= listed.responseEnd,
      );
      const canvas = document.createElement("canvas");
      const painter = canvas.getContext("2d", { willReadFrequently: true });
      const rows = shown.map(({ el }) => {
        painter.drawImage(el, 0, 0);
        return [
          el.closest(".member-name")?.innerText.trim(),
          painter.getImageData(0, 0, 1, 1).data.join(","),
        ];
      });
      const pixels = new Set(rows.map(([, pixel]) => pixel));
      return {
        rows,
        count: new Set(shown.map((r) => r.src)).size,
        colors: pixels.size,
        firstMs: Math.round(Math.min(...shown.map((r) => r.time)) - listed.responseEnd),
        lastMs: Math.round(Math.max(...shown.map((r) => r.time)) - listed.responseEnd),
        listMs: Math.round(listed.duration),
      };
    });
    const { rows, ...timing } = report;
    assert.deepEqual(new Map(rows), expected, "实际成员行和预期头像不一致");
    assert.equal(rows.length, 50);
    console.log(
      JSON.stringify({
        ...timing,
        matched: rows.length,
        batches: batches.map((b) => b.refIds.length),
      }),
    );
    assert.equal(report.count, 50);
    assert.equal(report.colors, 50, "专用夹具首像素须各不相同");
    assert.equal(batches.length, 1);
    assert.equal(batches[0].size, "SMALL");
    assert.ok(batches[0].refIds.length === 50 && ids.every((id) => batches[0].refIds.includes(id)));
    if (resources && ((i + 1) % 5 === 0 || i + 1 === repetitions)) {
      assert.equal(await sampleResources(50, i + 1), initial + 30, "翻页时对象 URL 未回落");
    }
    if (resources || i + 1 < repetitions) {
      await select(50, 20);
      await page.waitForTimeout(1000);
    }
  }
  if (resources) {
    assert.equal(await sampleResources(20, repetitions), initial, "返回首屏后对象 URL 数量变化");
    await page.getByText("工作台", { exact: true }).first().click();
    await page.waitForURL((url) => url.pathname.endsWith("/workbench"));
    // SPA 切页时顶栏图片也会重建，等工作台请求和重绘完成再取样。
    await page.waitForTimeout(1000);
    await page.waitForLoadState("networkidle");
    await page.waitForFunction((max) => window.liveUrlCount() <= max, initial - 20);
    await sampleResources(0, repetitions);
  }
  const original = process.env.FC2_DOWNLOAD_FILE;
  if (original) {
    // 自动化不操作系统对话框。由实际页面把下载流写入临时浏览器配置的私有文件。
    await page.goto(origin + "/downloads");
    await page.evaluate(() => {
      window.showSaveFilePicker = async () => {
        const root = await navigator.storage.getDirectory();
        return root.getFileHandle("download-check", { create: true });
      };
    });
    const expected = statSync(original).size;
    const file = page.getByText("下载", { exact: true }).first();
    await file.click();
    const result = await page.evaluate(async (size) => {
      const root = await navigator.storage.getDirectory();
      for (let i = 0; i < 240; i++) {
        const handle = await root.getFileHandle("download-check", { create: true });
        const stored = await handle.getFile();
        if (stored.size === size) {
          const sha = await crypto.subtle.digest("SHA-256", await stored.arrayBuffer());
          await root.removeEntry("download-check");
          return Array.from(new Uint8Array(sha), (b) => b.toString(16).padStart(2, "0")).join("");
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return null;
    }, expected);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(original)) hash.update(chunk);
    assert.ok(result && result === hash.digest("hex"), "下载不完整或摘要不匹配");
    console.log(JSON.stringify({ downloadBytes: expected, verified: true }));
  }
  if (process.env.FC3_GRID === "1") {
    const { verifyGrid } = await import("./verify-file-center-grid.mjs");
    await page.waitForLoadState("networkidle");
    await verifyGrid(page, fixtures);
  }
  if (verifiedBatch) {
    // 只在隔离账号执行。独立上下文保留退出前 Cookie，排除浏览器已清空身份的影响。
    const url = new URL(verifiedBatch.url());
    assert.equal(url.origin, origin);
    assert.equal(url.pathname, "/api/file/v1/thumbnails/batch");
    // 回放客户端按已校验的 URL 和方法生成协议头，保留原 Cookie、签名、上下文和正文。
    const headers = Object.fromEntries(
      Object.entries(await verifiedBatch.allHeaders()).filter(([name]) => !name.startsWith(":")),
    );
    const data = verifiedBatch.postDataBuffer();
    assert.equal(verifiedBatch.method(), "POST");
    assert.ok(data);
    assert.ok(headers.cookie);
    const replay = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const read = () => replay.request.post(url.href, { headers, data, maxRedirects: 0 });
      const before = await read();
      assert.equal(before.status(), 200);
      assert.ok((await before.body()).includes(Buffer.from("image/png")));
      await page.locator(".in-user-dropdown").click();
      await page.getByRole("menuitem", { name: "退出登录" }).click();
      await page.locator("#login-username").waitFor();
      const after = await read();
      assert.ok([401, 403].includes(after.status()));
      assert.ok(!(await after.body()).includes(Buffer.from("image/png")));
      console.log(JSON.stringify({ beforeLogout: before.status(), afterLogout: after.status() }));
    } finally {
      await replay.close();
    }
  }
} finally {
  await browser.close();
}
