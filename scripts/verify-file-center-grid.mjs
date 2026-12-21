// 在已登录租户站点上核验真实批次、摘要、像素和卸载行为。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export async function verifyGrid(page, fixtures) {
  const rows = Object.values(fixtures).slice(0, 200);
  assert.equal(new Set(rows.map((r) => r.refId)).size, 200);
  assert.equal(new URL(page.url()).origin, "https://127.0.0.1:19504");
  const live = () => page.evaluate(() => window.fcGridUrls.size);
  await page.evaluate(() => {
    const urls = new Set();
    window.fcGridUrls = urls;
    window.fcOriginalUrls = [URL.createObjectURL, URL.revokeObjectURL];
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.delete(url);
      revoke(url);
    };
  });
  let capture;
  try {
    for (const count of [50, 51, 100, 200]) {
      const expected = rows.slice(0, count);
      const responses = [];
      capture = (response) => {
        if (new URL(response.url()).pathname === "/api/file/v1/thumbnails/batch")
          responses.push(response);
      };
      page.on("response", capture);
      await page.evaluate((items) => window.renderAvatars(items), expected);
      await page.waitForFunction(
        (n) => document.querySelectorAll("#fc-test-grid img[src^='blob:']").length === n,
        count,
      );
      const pixels = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        return Promise.all(
          [...document.querySelectorAll("#fc-test-grid img")].map(async (img) => {
            await img.decode();
            ctx.drawImage(img, 0, 0);
            return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
          }),
        );
      });
      assert.deepEqual(
        pixels,
        expected.map((row) => row.pixel.slice(0, 3)),
      );
      page.off("response", capture);
      assert.equal(responses.length, Math.ceil(count / 50));
      const seen = new Set();
      for (const res of responses) {
        assert.equal(res.status(), 200);
        assert.equal(res.request().method(), "POST");
        const { refIds, size } = res.request().postDataJSON();
        assert.ok(refIds.length > 0 && refIds.length <= 50);
        assert.equal(size, "SMALL");
        const form = await new Response(await res.body(), {
          headers: { "Content-Type": res.headers()["content-type"] },
        }).formData();
        const { items } = JSON.parse(form.get("manifest"));
        assert.deepEqual(
          items.map((item) => item.refId),
          refIds,
        );
        for (const item of items) {
          const row = expected.find((e) => e.refId === item.refId);
          assert.ok(row && !seen.has(row.refId));
          seen.add(row.refId);
          assert.equal(item.version, row.version);
          assert.equal(item.status, "OK");
          const payload = await form.get(item.part).arrayBuffer();
          assert.equal(createHash("sha256").update(Buffer.from(payload)).digest("hex"), row.sha256);
        }
      }
      assert.equal(seen.size, count);
      assert.equal(await live(), count);
      await page.evaluate(() => window.renderAvatars([]));
      await page.waitForFunction(() => window.fcGridUrls.size === 0);
      console.log(
        JSON.stringify({ avatars: count, batches: responses.length, remaining: await live() }),
      );
    }
  } finally {
    if (capture) page.off("response", capture);
    await page.evaluate(() => {
      window.renderAvatars([]);
      [URL.createObjectURL, URL.revokeObjectURL] = window.fcOriginalUrls;
      delete window.fcOriginalUrls;
      delete window.fcGridUrls;
    });
  }
}
