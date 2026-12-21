// 隔离平台站点的 HTTP/1.1 浏览器混合连接探针。与性能矩阵分开执行。
import assert from "node:assert/strict";
import { readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { chromium } from "@playwright/test";

const dir = process.env.FC2_DIR;
assert.ok(dir && !(statSync(dir).mode & 0o077));
const account = process.env.FC3_LOGIN_FILE;
assert.ok(account && !(statSync(account).mode & 0o077));
const { username, password } = JSON.parse(readFileSync(account, "utf8"));
const fileId = readFileSync(dir + "/download", "utf8").trim();
assert.match(fileId, /^[a-f0-9-]{36}$/);
const first = Buffer.alloc(1024);
const source = openSync(dir + "/synthetic.pdf", "r");
try {
  assert.equal(statSync(dir + "/synthetic.pdf").size, 64 * 1024 * 1024);
  assert.equal(readSync(source, first), first.length);
} finally {
  closeSync(source);
}
const origin = "https://127.0.0.1:19503";
const browser = await chromium.launch({ channel: process.env.FC1_BROWSER || "chrome" });
try {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  page.setDefaultTimeout(15000);
  await page.goto(origin);
  await page.locator('input[type="text"]').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  const ready = page.waitForResponse((r) => r.url() === origin + "/api/iam/v1/me/bootstrap");
  await page.getByRole("button", { name: "登录" }).first().click();
  const response = await ready;
  assert.equal((await response.json()).data.context.domain, "PLATFORM");
  const sig = response.request().headers()["in-ca-sig"];
  assert.match(sig, /^[a-f0-9]{64}$/i);
  await page.waitForLoadState("networkidle");
  const { bytes, ...sample } = await page.evaluate(probe, { sig, fileId });
  assert.equal(sample.protocol, "http/1.1");
  assert.equal(sample.busy, "FileThrottled");
  assert.ok(sample.rejectionMs < 300 && sample.businessMs < 1000);
  assert.ok(first.equals(Buffer.from(bytes)), "取消后 Range 与原件不符");
  console.log(JSON.stringify(sample));
} finally {
  await browser.close();
}

async function probe({ sig, fileId }) {
  const headers = { "In-Ca-Sig": sig };
  const root = "/api/file/v1/platform/files/" + fileId;
  const get = (path, options = {}) =>
    fetch(path, {
      headers,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      ...options,
    });
  const refs = (await (await get(root + "/references")).json()).data;
  if (Number(refs.total) !== 1) throw Error("需要单引用的已授权平台附件");
  const refId = refs.items[0].refId;
  const path = root + "/download?refId=" + encodeURIComponent(refId);
  const cancel = new AbortController();
  const signal = AbortSignal.any([cancel.signal, AbortSignal.timeout(12000)]);
  let sample;
  try {
    const pool = await Promise.all(Array.from({ length: 5 }, () => get(path, { signal })));
    if (
      pool.some(
        (r) => r.status !== 200 || !r.body || Number(r.headers.get("Content-Length")) !== 67108864,
      )
    )
      throw Error("五路下载未全部就绪");
    const start = performance.now();
    const extra = await get("/api/file/v1/thumbnails/batch", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ refIds: [refId], size: "SMALL" }),
    });
    if (
      extra.status !== 429 ||
      extra.headers.get("Retry-After") !== "3" ||
      !extra.headers.get("Cache-Control")?.includes("no-store")
    )
      throw Error("额外的缩略图未按约定拒绝");
    const busy = (await extra.json()).code;
    const sent = performance.now();
    const bootstrap = "/api/iam/v1/me/bootstrap";
    performance.clearResourceTimings();
    const business = await get(bootstrap);
    if (business.status !== 200 || (await business.json()).data.context.domain !== "PLATFORM")
      throw Error("业务初始化失败");
    const timing = performance.getEntriesByName(location.origin + bootstrap).at(-1);
    sample = {
      protocol: timing.nextHopProtocol,
      downloads: pool.length,
      busy,
      rejectionMs: Math.round(sent - start),
      businessMs: Math.round(performance.now() - sent),
    };
  } finally {
    cancel.abort();
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
  const range = await get(path, { headers: { ...headers, Range: "bytes=0-1023" } });
  if (range.status !== 206 || range.headers.get("Content-Range") !== "bytes 0-1023/67108864")
    throw Error("取消后未恢复下载额度");
  return { ...sample, range: range.status, bytes: [...new Uint8Array(await range.arrayBuffer())] };
}
