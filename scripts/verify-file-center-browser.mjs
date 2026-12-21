// 仅连接本机隔离夹具。浏览器运行 admin-core 实际请求栈，模拟宿主身份和 UI。
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import vue from "@vitejs/plugin-vue";
import { build } from "vite";

const origin = "https://127.0.0.1:19413";
const session = process.env.FC1_SESSION;
const token = process.env.FC1_MOCK_TOKEN;
assert.ok(session && token, "缺少隔离夹具的临时身份");
const root = resolve("packages/admin-core/src");
const entry = resolve(root, "fixture.ts");
const shim = resolve(root, "fixture-ui.ts");
const mock = [
  "stores/modules/auth",
  "stores/modules/app",
  "runtime",
  "auth/browserContext",
  "auth/organizations",
  "components/nprogress",
  "utils/message",
  "utils/security",
  "utils",
];
const bundle = await build({
  configFile: false,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __VUE_OPTIONS_API__: true,
    __VUE_PROD_DEVTOOLS__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
  },
  logLevel: "error",
  root,
  resolve: {
    alias: [
      ...mock.map((name) => ({ find: "@/" + name, replacement: shim })),
      { find: "@", replacement: root },
    ],
  },
  plugins: [
    vue(),
    {
      name: "fc1-host",
      resolveId(id) {
        if (id === entry || id === shim) return id;
      },
      load(id) {
        if (id === entry)
          return `import * as file from "./api/common/files";
      import {parseThumbnails} from "./files/thumbnails";
      import {rememberSessionContext} from "@ingot/auth-core";
      rememberSessionContext({contextVersion:"fixture-context"});
      import {createApp,h} from "vue";
      import {createPinia} from "pinia";
      import InAvatar from "./components/avatar/InAvatar.vue";
      import {useFileImageScope} from "./files/useFileImage";
      import {usePermissions} from "@/stores/modules/auth";
      let app;
      function mount(rows) {
        app?.unmount();
        document.body.innerHTML='<main style="display:grid;grid-template-columns:repeat(10,64px)"></main>';
        app=createApp({setup(){
          const scope=useFileImageScope();
          window.renew=scope.renew;
          return ()=>rows.map((file,i)=>h(InAvatar,{src:{refId:file.refId,version:file.version},name:"成员"+i,key:i,size:64,showName:false}));
        }});
        app.use(createPinia());
        app.mount("main");
      }
      window.fc={...file,parseThumbnails,mount,unmount:()=>app.unmount(),switchIdentity:()=>usePermissions().contextEpoch++};`;
        if (id === shim)
          return `import {reactive} from "vue";const permissions=reactive({contextEpoch:1});export const useAuthStore=()=>({switchingIdentity:false,loggingOut:false}),
      usePermissions=()=>permissions,useAppStore=()=>({app:{login:{fingerprintEnabled:true}}}),
      getAdminRuntimeConfig=()=>({login:{appId:"tenant-admin",entry:"tenant"},net:{},storage:{storePrefix:"fc1"}}),
      confirmBrowserSession=async()=>({contextVersion:"fixture-context"}),
      reconcileOrganizationContext=()=>{},refreshSessionPermissions=()=>{},isString=v=>typeof v==="string",Message={error(){},warning(){}},Confirm=()=>{},
      logoutAndReload=()=>{window.unexpectedLogout=true};
      export default {start(){},done(){}};`;
      },
    },
  ],
  build: { write: false, minify: false, lib: { entry, name: "fixture", formats: ["iife"] } },
});
const fixture = async (id) => {
  const response = await fetch("http://127.0.0.1:19414/fixture/" + id, {
    method: "POST",
    headers: { "X-Test": token },
  });
  assert.equal(response.status, 200, "业务事务失败");
  return response.json();
};
const browser = await chromium.launch({ channel: process.env.FC1_BROWSER || "chrome" });
try {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const seen = [];
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (!/^\/(api|files)\//.test(path)) return;
    const req = r.request();
    seen.push({
      method: req.method(),
      path: path.replace(/[a-f0-9-]{36}/g, "id"),
      status: r.status(),
      headers: r.headers(),
      sent: req.headers(),
    });
    if (r.status() >= 400) console.log(req.method(), seen.at(-1).path, r.status());
  });
  page.on("pageerror", (e) => console.error(e.message.slice(0, 140)));
  await page.goto(origin + "/");
  const preflight = () =>
    page.evaluate(async () => {
      const response = await fetch("/files/v1/uploads/00000000-0000-0000-0000-000000000000", {
        method: "PUT",
        headers: { "In-Bff-Context-Version": "expired", "Content-Type": "image/png" },
        body: "denied",
      });
      return [response.status, (await response.json()).code];
    });
  assert.equal((await preflight())[0], 401);
  await context.addCookies([
    { url: origin, name: "__Host-IN_TENANT_SESSION", value: session, secure: true, httpOnly: true },
  ]);
  assert.deepEqual(await preflight(), [409, "BFF_CONTEXT_CHANGED"]);
  for (const status of [403, 413, 429, 503, "password"]) {
    const rejected = await page.evaluate(async (n) => {
      const r = await fetch("/files/v1/uploads/00000000-0000-0000-0000-000000000000", {
        method: "PUT",
        body: "denied",
        headers: {
          "In-Bff-Context-Version": "fixture-context",
          "Content-Type": "image/png",
          "X-Fixture-Failure": String(n),
        },
      });
      return [
        r.status,
        r.headers.get("Retry-After"),
        r.headers.get("Cache-Control"),
        (await r.json()).code,
      ];
    }, status);
    assert.equal(rejected[0], status === "password" ? 403 : status);
    if (status === "password") assert.equal(rejected[3], "PasswordChangeRequired");
    if (status === 429) assert.equal(rejected[1], "2");
    assert.match(rejected[2], /no-store/);
  }
  for (const path of [
    "/_ingot_file/authorize",
    "/_ingot_file/nav/references/forged/preview",
    "/_ingot_file/nav-read/forged",
    "/_ingot_file/page?code=410",
    "/_ingot_file/read/forged",
    "/inner/file/v1/transfer-checks",
    "/api/inner/file/v1/transfers/forged",
  ]) {
    const denied = await page.request.get(origin + path);
    assert.equal(denied.status(), 404);
    assert.doesNotMatch(await denied.text(), /minio|rustfs|<Error>|<div id="app"/i);
  }
  await page.addScriptTag({ content: bundle[0].output[0].code });
  const lifecycle = await page.evaluate(async () => {
    const fc = window.fc;
    const body = {
      purpose: "tenant-member-avatar-update",
      targetId: "1001",
      contentType: "image/png",
      size: 24,
      filename: "intent.png",
    };
    const createId = crypto.randomUUID();
    const first = (await fc.CreateUploadAPI(body, createId)).data;
    const duplicate = (await fc.CreateUploadAPI(body, createId)).data;
    const cancel = (await fc.CancelUploadAPI(first.uploadId, crypto.randomUUID())).data;
    const raw = async (extra) => {
      const response = await fetch("/api/file/v1/uploads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "In-Bff-Context-Version": "fixture-context",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ ...body, ...extra }),
      });
      return response.status;
    };
    return [
      first.uploadId === duplicate.uploadId,
      cancel.state,
      await raw({ purpose: "unregistered" }),
      await raw({ ownerKey: "other" }),
      await raw({ size: 5242881 }),
    ];
  });
  assert.deepEqual(lifecycle, [true, "CANCELLED", 403, 400, 413]);
  const upload = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.getContext("2d").fillRect(0, 0, 32, 32);
    const blob = await new Promise((r) => canvas.toBlob(r));
    const image = new File([blob], "image.png", { type: "image/png" });
    const form = new window.fc.ImageUpload();
    const start = () =>
      form.start(image, "tenant-member-avatar-update", "1001", (n) => (window.loaded = n));
    const promise = start();
    if (promise !== start()) throw Error("duplicate upload");
    const u = await promise;
    window.savedUpload = u.uploadId;
    const state = (await window.fc.FileOperationAPI(form.completeId)).data.state;
    return {
      id: u.uploadId,
      ready: u.state,
      expires: u.expiresAt,
      state,
      progress: window.loaded === image.size,
    };
  });
  assert.equal(upload.ready, "READY");
  assert.equal(upload.state, "COMMITTED");
  assert.match(upload.expires, /Z$/);
  assert.equal(upload.progress, true);
  const ref = await fixture(upload.id);
  await waitReady(1);
  const result = await page.evaluate(
    async ({ id, ref }) => {
      const fc = window.fc;
      const state = (await fc.UploadStatusAPI(id)).data.state;
      const refs = [
        ref,
        ...Array.from({ length: 49 }, (_, i) => ({ refId: "missing" + i, version: "1" })),
      ];
      const batch = (
        await fc.BatchThumbnailsAPI(
          refs.map((v) => v.refId),
          "SMALL",
        )
      ).data;
      const parts = await fc.parseThumbnails(batch, refs, "SMALL");
      if (!parts.size)
        throw Error(
          JSON.parse((await new Response(batch).formData()).get("manifest"))
            .items.map((i) => i.status)
            .join(","),
        );
      const preview = (await fc.PreviewFileAPI(ref)).data;
      const range = (await fc.DownloadFileAPI(ref, { range: "bytes=0-7" })).data;
      await fc.DownloadFileAPI(ref, { head: true });
      const directory = await navigator.storage.getDirectory();
      const handle = await directory.getFileHandle("fc1.png", { create: true });
      const target = await handle.createWritable();
      await fc.DownloadFileAPI(ref, { target });
      const bytes = await (await handle.getFile()).arrayBuffer();
      const count = bytes.byteLength;
      const expected = new Uint8Array(await preview.arrayBuffer());
      const closed = new Uint8Array(bytes).every((v, i) => v === expected[i]);
      await directory.removeEntry("fc1.png");
      const invalid = await fc
        .DownloadFileAPI(ref, { range: "bytes=99999999-" })
        .catch((e) => e.status);
      return {
        state,
        parts: parts.size,
        range: range.size,
        stream: closed && count === preview.size && count > 0,
        invalid,
        fs: typeof window.showSaveFilePicker,
      };
    },
    { id: upload.id, ref },
  );
  console.log(browser.version(), result);
  assert.deepEqual(
    { ...result, fs: undefined },
    { state: "BOUND", parts: 1, range: 8, stream: true, invalid: 416, fs: undefined },
  );
  assert.equal(seen.filter((r) => r.path.endsWith("/thumbnails/batch")).length, 1);
  const rows = await avatars(page, seen);
  if (process.env.FC1_TEST_OUTAGE === "1") {
    const { execFileSync } = await import("node:child_process");
    const name = process.env.FC1_NAME + "-" + process.env.FC1_ADAPTER;
    assert.match(name, /^ingot-fc-[a-f0-9]{8}-(minio|rustfs)$/);
    const docker = (action) => execFileSync("docker", [action, name], { stdio: "ignore" });
    docker("pause");
    try {
      const list = await fixture("list");
      assert.equal(list.length, 52);
      assert.ok(
        rows.every((row) =>
          list.some((item) => item.refId === row.refId && item.target === row.target),
        ),
      );
      const failure = await page.evaluate(async (ref) => {
        const status = (await window.fc.UploadStatusAPI(window.savedUpload)).data.state;
        const response = await fetch("/api/file/v1/references/" + ref.refId + "/download", {
          headers: { "In-Bff-Context-Version": "fixture-context" },
        });
        const body = await response.text();
        return [status, response.status, /minio|rustfs|x-amz|<Error>|signature|<html/i.test(body)];
      }, ref);
      assert.deepEqual(failure, ["BOUND", 503, false]);
      console.log("storage unavailable", failure);
    } finally {
      docker("unpause");
    }
  }
  await fixture("revoke");
  const denied = await page.evaluate(async (ref) => {
    const status = await window.fc.PreviewFileAPI(ref).catch((e) => e.status);
    return [status, !!window.unexpectedLogout];
  }, ref);
  assert.deepEqual(denied, [404, false]);
  for (const { headers, sent } of seen) {
    assert.doesNotMatch(
      JSON.stringify(headers),
      /minio|rustfs|x-amz-|x-accel|x-fc-|signedheaders/i,
    );
    assert.equal(sent["in-crypto-version"], undefined);
  }
  assert.ok(seen.some((r) => r.sent["in-ca-sig"]));
  assert.equal(seen.filter((r) => r.method === "PUT" && r.status === 200).length, 52);
  assert.ok(seen.some((r) => r.status === 206 && /^bytes 0-7\//.test(r.headers["content-range"])));
  assert.ok(
    seen.some(
      (r) =>
        r.path.endsWith("/download") && r.headers["content-disposition"]?.startsWith("attachment"),
    ),
  );
  assert.ok(
    seen.some(
      (r) => r.path.endsWith("/preview") && r.headers["content-disposition"]?.startsWith("inline"),
    ),
  );
  const nav = await context.newPage();
  for (const [status, word] of [
    [401, "登录"],
    [403, "权限"],
    [404, "不存在"],
    [410, "失效"],
    [429, "频繁"],
    [503, "暂时不可用"],
  ]) {
    await nav.setExtraHTTPHeaders({ "X-Fixture-Page": String(status) });
    const response = await nav.goto(origin + "/api/file/v1/references/" + ref.refId + "/preview");
    const html = await nav.content();
    assert.equal(response.status(), status);
    assert.ok(html.includes(word), html);
    assert.doesNotMatch(html, /minio|rustfs|x-amz-|signature|<Error>/i);
    assert.ok(!html.includes(ref.refId));
  }
  console.log("FC1 PASS");
} finally {
  await browser.close();
}

async function waitReady(expected) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if ((await fixture("stats")).ready === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("派生图未完成");
}

async function avatars(page, seen) {
  await page.evaluate(() => {
    const urls = new Set();
    const create = URL.createObjectURL.bind(URL),
      release = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.delete(url);
      release(url);
    };
    window.liveUrls = () => urls.size;
  });
  const rows = [];
  for (let i = 1; i <= 51; i++) {
    const target = String(1001 + i);
    const id = await page.evaluate(
      async ({ target, i }) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext("2d");
        const pixels = ctx.createImageData(64, 64);
        let seed = i;
        for (let j = 0; j < pixels.data.length; j += 4) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          pixels.data.set([seed >>> 24, (seed >>> 16) & 255, seed & 255, 255], j);
        }
        pixels.data.set([i, 128, 255 - i, 255], 0);
        ctx.putImageData(pixels, 0, 0);
        const blob = await new Promise((r) => canvas.toBlob(r));
        const image = new File([blob], "avatar.png", { type: "image/png" });
        const upload = await new window.fc.ImageUpload().start(
          image,
          i % 2 ? "tenant-member-avatar-update" : "tenant-member-avatar-rejoin",
          target,
        );
        return upload.uploadId;
      },
      { i, target },
    );
    rows.push({ ...(await fixture(id)), target, i });
  }
  await waitReady(52);
  async function show(name, refs, expected, authorized, requests = 1, renew = false) {
    const before = await fixture("stats"),
      start = seen.length;
    const time = Date.now();
    await page.evaluate(({ refs, renew }) => (renew ? window.renew() : window.fc.mount(refs)), {
      refs,
      renew,
    });
    await page.waitForFunction(
      (n) =>
        [...document.images].filter((img) => img.complete && img.naturalWidth === 64).length === n,
      expected.length,
      { timeout: 6500 },
    );
    const actual = await page.evaluate(async () => {
      const ctx = document.createElement("canvas").getContext("2d");
      const result = [];
      for (const cell of document.querySelectorAll("main .in-avatar")) {
        const img = cell.querySelector("img");
        if (!img?.getAttribute("src")) {
          result.push(null);
          continue;
        }
        await img.decode();
        ctx.drawImage(img, 0, 0);
        const [red, green, blue] = ctx.getImageData(0, 0, 1, 1).data;
        if (green !== 128 || blue !== 255 - red) throw Error("错误内容");
        result.push(red);
      }
      return result;
    });
    const elapsed = Date.now() - time;
    assert.deepEqual(
      actual,
      refs.map((r) => (expected.includes(r.i) ? r.i : null)),
    );
    const after = await fixture("stats");
    const batches = seen.slice(start).filter((r) => r.path.endsWith("/thumbnails/batch"));
    const gets = after.storage.gets - before.storage.gets;
    console.log(
      "avatars",
      name,
      JSON.stringify({
        elapsed,
        images: expected.length,
        batches: batches.length,
        gets,
        hits: after.storage.hits - before.storage.hits,
        items: after.items - before.items,
        rpc: after.rpc - before.rpc,
        sql: after.sql - before.sql,
      }),
    );
    assert.equal(batches.length, requests);
    assert.equal(after.evaluations - before.evaluations, requests);
    assert.equal(after.rpc - before.rpc, requests);
    assert.equal(after.sql - before.sql, requests);
    assert.equal(after.items - before.items, authorized);
    assert.equal(await page.evaluate(() => window.liveUrls()), new Set(expected).size);
    return gets;
  }
  const ids = (list) => list.map((r) => r.i);
  const fifty = rows.slice(0, 50);
  for (const n of [1, 10, 50]) {
    await fixture("cold");
    const visible = rows.slice(0, n);
    assert.equal(await show("cold-" + n, visible, ids(visible), n), n);
  }
  assert.equal(await show("warm-50", fifty, ids(fifty), 50, 1, true), 0);
  await fixture("partial");
  await show("revoked-5", fifty, ids(fifty.slice(5)), 50, 1, true);
  const mixed = fifty
    .slice(0, 45)
    .concat(fifty.slice(45).map((r) => ({ ...r, refId: "missing" + r.i })));
  await show("mixed", mixed, ids(fifty.slice(5, 45)), 45);
  await fixture("restore");
  await show("51", rows, ids(rows), 51, 2);
  const repeat = Array.from({ length: 50 }, (_, i) => rows[i % 10]);
  await show("duplicate", repeat, ids(repeat), 10);
  await fixture("slow-" + fifty[0].refId);
  await show("slow", fifty, ids(fifty.slice(1)), 50);
  await fixture("restore");
  const beforeDelay = await fixture("stats");
  assert.equal(beforeDelay.storage.active, 0);
  assert.equal(beforeDelay.storage.inflight, 0);
  assert.equal(beforeDelay.storage.queued, 0);
  await fixture("offline");
  const blocked = await page.evaluate(
    async (refs) =>
      window.fc
        .BatchThumbnailsAPI(
          refs.map((r) => r.refId),
          "SMALL",
        )
        .catch((e) => e.status),
    fifty,
  );
  assert.equal(blocked, 503);
  await fixture("restore");
  // 保持旧身份响应在途，切换后不得重新写回旧 URL。
  const sent = page.waitForRequest((r) => r.url().endsWith("/thumbnails/batch"));
  await fixture("slow-" + fifty[0].refId);
  await page.evaluate((rows) => window.fc.mount(rows), fifty);
  await sent;
  const deadline = Date.now() + 4000;
  while ((await fixture("stats")).storage.inflight === 0) {
    if (Date.now() >= deadline) throw new Error("未观测到在途请求");
  }
  await page.evaluate(() => window.fc.switchIdentity());
  for (;;) {
    const { storage } = await fixture("stats");
    if (!storage.active && !storage.inflight && !storage.queued) break;
    if (Date.now() >= deadline) throw new Error("切换身份后资源没有释放");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await fixture("restore");
  assert.equal(await page.evaluate(() => window.liveUrls()), 0);
  assert.equal(
    await page.evaluate(() => Array.from(document.images).some((img) => img.hasAttribute("src"))),
    false,
  );
  await page.evaluate(() => window.fc.unmount());
  return rows;
}
