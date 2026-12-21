// 在隔离 Nginx 中使用真实浏览器和可控慢上游。只允许回环测试，不向业务服务发请求。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import { chromium } from "@playwright/test";

const folder = mkdtempSync(join(tmpdir(), "fc1-budget-"));
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const template = (name) =>
  readFileSync(new URL("../deploy/nginx/" + name, import.meta.url), "utf8");
const write = (name, value) => writeFileSync(join(folder, name), value);
const held = new Set();
let calls = 0;
const upstream = createServer((req, res) => {
  req.resume();
  if (req.url === "/business") return res.end("ok");
  if (req.url.startsWith("/file/v1/")) {
    calls++;
    res.setHeader("X-Accel-Redirect", "/_ingot_file/read/" + calls);
    return res.end();
  }
  if (!req.url.startsWith("/inner/file/v1/transfers/")) {
    calls++;
    return res.writeHead(404).end();
  }
  held.add(res);
  res.on("close", () => held.delete(res));
});
const release = () => {
  for (const res of held) res.end("done");
};
async function waitFor(predicate, message) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await pause(15);
  }
  throw Error(message + " held=" + held.size);
}

const upload = "/files/v1/uploads/" + "a".repeat(36);
const batch = "/api/file/v1/thumbnails/batch";
const download = "/api/file/v1/references/example/download";
let id, browser;
try {
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  write("file-entry.js", template("file-entry.js"));
  write(
    "file.h1.conf",
    template("file.h1.conf").replace("# FC1_SITE_APPS", '"tenant.test" tenant;'),
  );
  write(
    "file.locations.conf",
    template("file.locations.conf").replaceAll("https://fc1_private", "http://fc1_private"),
  );
  write("edge.inc", template("edge.inc").replace(/^proxy_ssl_.*$/gm, ""));
  execFileSync(
    "openssl",
    [
      "req",
      "-nodes",
      "-new",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-subj",
      "/CN=localhost",
      "-days",
      "1",
      "-keyout",
      join(folder, "key"),
      "-out",
      join(folder, "cert"),
    ],
    { stdio: "ignore" },
  );
  write(
    "nginx.conf",
    `
load_module modules/ngx_http_js_module.so;
worker_processes 2;
events {}
http {
  access_log off;
  include /etc/nginx/fc1/file.h1.conf;
  upstream fc1_private { server host.docker.internal:${upstream.address().port}; }
  server {
    listen 8080; listen 8081;
    listen 8443 ssl;
    ssl_certificate /etc/nginx/fc1/cert;
    ssl_certificate_key /etc/nginx/fc1/key;
    http2 on;
    include /etc/nginx/fc1/file.locations.conf;
    location = /favicon.ico { return 204; }
    location = / { default_type text/html; return 200 '<title>Capacity</title>'; }
    location = /business { proxy_pass http://fc1_private; }
  }
}`,
  );
  id = docker(
    "run",
    "-d",
    "--pull=never",
    ...[8080, 8081, 8443].flatMap((p) => ["-p", "127.0.0.1::" + p]),
    "-v",
    folder + ":/etc/nginx/fc1:ro",
    process.env.FC1_NGINX_IMAGE || "nginx:stable-alpine",
    "nginx",
    "-c",
    "/etc/nginx/fc1/nginx.conf",
    "-g",
    "daemon off;",
  );
  const ports = [8080, 8081, 8443].map((p) =>
    Number(
      docker("port", id, p + "/tcp")
        .split(":")
        .at(-1),
    ),
  );
  const send = (path, headers = {}, index = 0) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: ports[index],
          path,
          agent: false,
          headers: { Host: "tenant.test", ...headers },
          method: path === batch ? "POST" : path === upload ? "PUT" : "GET",
        },
        (res) => {
          res.resume();
          res.on("end", () => resolve([res.statusCode, res.headers["retry-after"]]));
        },
      );
      req.on("error", reject);
      req.setTimeout(4500, () => req.destroy(Error("timeout")));
      req.end(path === upload ? "x" : undefined);
    });
  for (let attempt = 0; attempt < 25; attempt++) {
    try {
      await send("/");
      break;
    } catch (err) {
      if (attempt === 24) throw err;
      await pause(75);
    }
  }
  assert.deepEqual(await send("/business"), [200, undefined]);
  for (const [group, headers] of Object.entries({
    DEVICE: {
      Cookie: "__Host-IN_PLATFORM_SESSION=a; __Host-IN_TENANT_SESSION=b",
      "In-Ca-Sig": "a".repeat(64),
    },
    IPUA: { "User-Agent": "same-browser", Cookie: "__Host-IN_TENANT_SESSION=b" },
    unknown: {},
  })) {
    const pending = Array.from({ length: 4 }, (_, i) => send(batch, headers, i % 2));
    await waitFor(() => held.size === 4, group);
    const before = calls;
    assert.deepEqual(await send(batch, headers, 1), [429, "3"]);
    assert.equal(calls, before);
    pending.push(send(download, { ...headers, "Sec-Fetch-Mode": "navigate" }));
    await waitFor(() => held.size === 5, "navigation");
    assert.deepEqual(await send(download, headers, 1), [429, "3"]);
    assert.deepEqual(await send(download, { ...headers, "Sec-Fetch-Mode": "navigate" }), [
      429,
      "3",
    ]);
    assert.deepEqual(await send(upload, headers), [429, "3"]);
    assert.equal(calls, before + 1);
    assert.deepEqual(await send("/business"), [200, undefined]);
    release();
    assert.ok((await Promise.all(pending)).every(([status]) => status === 200));
    console.log(group, "H1 4+1, both listeners, business OK");
  }
  const start = performance.now();
  assert.equal((await send(batch))[0], 503);
  const elapsed = Math.round(performance.now() - start);
  assert.ok(elapsed >= 1800 && elapsed < 3500);
  await waitFor(() => held.size === 0, "thumbnail transfer timed out");
  assert.deepEqual(await send("/business"), [200, undefined]);
  console.log("Connected thumbnail transfer timed out and released in", elapsed, "ms");
  const total = Array.from({ length: 32 }, (_, i) =>
    send(
      download,
      {
        Cookie: "__Host-IN_TENANT_SESSION=test",
        "In-Ca-Sig": Math.floor(i / 4)
          .toString(16)
          .repeat(64),
      },
      i % 2,
    ),
  );
  await waitFor(() => held.size === 32, "total");
  assert.deepEqual(await send(download, { "User-Agent": "overflow" }), [429, "3"]);
  assert.deepEqual(await send("/business"), [200, undefined]);
  release();
  assert.ok((await Promise.all(total)).every(([status]) => status === 200));
  console.log("Global 32 streams, independent devices, business OK");
  browser = await chromium.launch({ channel: "chrome", args: ["--no-proxy-server"] });
  for (const [proto, port, max] of [
    ["http", ports[0], 5],
    ["https", ports[2], 16],
  ]) {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await context.addInitScript(() =>
      Object.defineProperty(navigator, "locks", { value: undefined }),
    );
    const pages = await Promise.all([context.newPage(), context.newPage()]);
    await Promise.all(pages.map((page) => page.goto(proto + "://127.0.0.1:" + port)));
    for (let i = 0; i < max; i++) {
      if (i === 6) {
        await waitFor(() => held.size === 6, "h2 six streams");
        assert.equal(await pages[0].evaluate(async () => (await fetch("/business")).status), 200);
      }
      await pages[i % 2].evaluate(
        (url) => {
          window.pending ??= [];
          window.abort ??= new AbortController();
          window.pending.push(fetch(url, { signal: window.abort.signal }).catch(() => null));
        },
        download.replace("example", "example" + i),
      );
    }
    await waitFor(() => held.size === max, proto);
    const status = (url) =>
      pages[0].evaluate(async (path) => {
        const res = await fetch(path);
        await res.text();
        return [res.status, performance.getEntriesByName(res.url).at(-1).nextHopProtocol];
      }, url);
    const protocol = proto === "http" ? "http/1.1" : "h2";
    assert.deepEqual(await status(download), [429, protocol]);
    assert.deepEqual(await status("/business"), [200, protocol]);
    await Promise.all(pages.map((page) => page.evaluate(() => window.abort.abort())));
    await waitFor(() => held.size === 0, "cancel");
    await context.close();
    console.log("Chrome", protocol, max, "two tabs, overload, business and cancellation OK");
  }
} catch (err) {
  if (id) docker("logs", "--tail", "12", id);
  throw err;
} finally {
  release();
  await browser?.close();
  if (id) docker("rm", "-f", "-v", id);
  upstream.close();
  rmSync(folder, { recursive: true, force: true });
}
