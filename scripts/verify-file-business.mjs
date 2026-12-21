// 仅用于本机文件中心联验。使用真实租户宿主登录，身份只存在浏览器上下文中。
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { chromium } from "@playwright/test";

const origin = "https://127.0.0.1:19504";
const ui = process.argv[3] === "ui";
const multi = process.argv[3] === "tabs";
const queue = ui || multi || process.argv[3] === "queue";
assert.ok(!process.argv[3] || queue);
const fixture = queue ? process.env.FC2_LOGIN_FILE : process.env.FC3_WRITER_LOGIN;
assert.ok(fixture && !(statSync(fixture).mode & 0o077), "临时账号须仅本人可读");
const { username, password, tenantName } = JSON.parse(readFileSync(fixture, "utf8"));
const rounds = Number(process.argv[2] ?? 1);
assert.ok(Number.isInteger(rounds) && rounds > 0 && rounds <= 100);
const browser = await chromium.launch({ channel: process.env.FC1_BROWSER || "chrome" });
try {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1680, height: 5200 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const start = Date.now();
  await page.goto(origin);
  await page.locator('input[type="text"]').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  const ready = page.waitForResponse(
    (response) => response.url() === origin + "/api/iam/v1/me/bootstrap",
  );
  await page.getByRole("button", { name: "登录" }).first().click();
  const org = page.getByText(tenantName, { exact: true }).first();
  if ((await Promise.race([ready, org.waitFor().then(() => "select")])) === "select")
    await org.click();
  const response = await ready;
  const login = await response.json();
  assert.equal(login.code, "S0200");
  assert.equal(login.data.context.domain, "TENANT");
  assert.equal(
    String(login.data.context.tenantId),
    queue ? "810000" : "810500",
    "只能使用指定联验组织",
  );
  const original = response.request().headers();
  const headers = { Origin: origin, Referer: origin + "/" };
  for (const key of ["in-ca-sig", "in-bff-context-version", "user-agent"]) {
    assert.ok(original[key]);
    headers[key] = original[key];
  }
  const loginReady = Date.now();

  if (queue) {
    assert.ok(ui || [2, 4, 6].includes(rounds));
    const tabs = [page];
    if (multi) {
      for (let i = 1; i < rounds; i++) {
        const tab = await page.context().newPage();
        tab.setDefaultTimeout(15000);
        await tab.goto(origin);
        await tab.getByText("成员", { exact: true }).last().waitFor();
        await tab.waitForLoadState("networkidle");
        tabs.push(tab);
      }
    }
    await page.waitForLoadState("networkidle");
    console.log("READY");
    // 驱动端暂停专用文件网关后放行，脚本本身不操作容器。
    const { once } = await import("node:events");
    await once(process.stdin, "data");
    process.stdin.pause();
    if (multi) {
      await probeTabs(tabs);
    } else if (ui) {
      await probeMembers(page);
    } else {
      const sample = await page.evaluate(probeQueue, {
        count: rounds,
        headers: {
          "in-ca-sig": headers["in-ca-sig"],
          "in-bff-context-version": headers["in-bff-context-version"],
        },
      });
      console.log(JSON.stringify(sample));
      assert.equal(sample.protocol.length, 1);
      assert.ok(Math.max(...sample.fileMs) < 2500, "无响应批次未及时结束");
      const [protocol] = sample.protocol;
      assert.ok(["http/1.1", "h2"].includes(protocol));
      const admitted = protocol === "http/1.1" ? Math.min(4, rounds) : rounds;
      assert.equal(sample.slowMs.length, admitted);
      assert.equal(sample.busyMs.length, rounds - admitted);
      assert.ok(
        sample.slowMs.every((ms) => ms >= 1500),
        "未复现上游慢响应",
      );
      assert.ok(
        sample.busyMs.every((ms) => ms < 300),
        "过量批次拒绝过慢",
      );
      assert.ok(sample.firstMember.beforeSendMs < 300, "业务连接排队过长");
      assert.equal(sample.beforeFirstSlow, 20, "文件慢请求期间业务未全部完成");
    }
  } else {
    async function api(method, path, data) {
      const result = await page.request.fetch(origin + "/api/iam/v1/" + path, {
        method,
        headers,
        data,
        maxRedirects: 0,
        timeout: 10000,
      });
      try {
        assert.equal(result.status(), 200, method + " 请求失败");
        const body = await result.json();
        assert.equal(body.code, "S0200");
        return body.data;
      } finally {
        await result.dispose();
      }
    }

    const groups = "tenant/groups";
    const timings = [];
    for (let index = 0; index < rounds; index++) {
      const begin = Date.now();
      const context = (await api("GET", "me/bootstrap")).context;
      assert.equal(context.domain, "TENANT");
      assert.equal(String(context.tenantId), "810500");
      const name = "fc3-" + randomUUID().slice(0, 18);
      const draft = { name, selection: { members: [], departments: [] } };
      const created = await api("POST", groups, draft);
      assert.match(String(created.id), /^[1-9][0-9]{0,19}$/);
      const path = groups + "/" + created.id;
      const first = await api("GET", path);
      assert.equal(first.record.id, created.id);
      assert.equal(first.record.name, name);
      try {
        const group = { ...draft, name: name + "-ok" };
        const updated = await api("PUT", path, { expectedVersion: first.version, group });
        const after = await api("GET", path);
        assert.equal(after.record.name, group.name);
        assert.equal(after.record.id, created.id);
        assert.notEqual(after.version, first.version);
        assert.equal(after.version, updated.version);
      } finally {
        const removed = await api("DELETE", path);
        assert.equal(removed.id, created.id);
      }
      const pageData = await api("GET", groups + "?page=1&pageSize=10&name=" + name);
      assert.equal(Number(pageData.total), 0);
      assert.equal(pageData.items.length, 0);
      timings.push(Date.now() - begin);
    }
    console.log(JSON.stringify({ start, loginReady, end: Date.now(), rounds, cycleMs: timings }));
  }
} finally {
  await browser.close();
}

// 在页面的网络栈内发请求，覆盖同源连接排队。
async function probeQueue({ count, headers }) {
  const options = { headers, cache: "no-store", redirect: "error" };
  async function business(path) {
    const response = await fetch("/api/iam/v1/" + path, options);
    const body = await response.json();
    if (response.status !== 200 || body.code !== "S0200") throw Error("业务读取失败");
    return body.data;
  }
  async function members(page) {
    const data = await business("tenant/members?page=" + page + "&pageSize=50");
    const refs = data.items.map(({ record }) => record.avatar.refId);
    if (refs.length !== 50 || !refs.every(Boolean)) throw Error("缺少头像");
    return refs;
  }
  const pages = [];
  for (let i = 1; i <= 4; i++) pages.push(await members(i));
  if (new Set(pages.flat()).size !== 200) throw Error("需要 200 个不同引用");
  performance.clearResourceTimings();
  const start = performance.now();
  const files = Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const response = await fetch("/api/file/v1/thumbnails/batch", {
        ...options,
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ refIds: pages[i % 4], size: "SMALL" }),
      });
      const body = await response.text();
      const busy = response.status === 429;
      if (
        (!busy && response.status !== 503) ||
        /minio/i.test(body) ||
        JSON.parse(body).code !== (busy ? "FileThrottled" : "FileUnavailable") ||
        (busy &&
          (response.headers.get("Retry-After") !== "3" ||
            !response.headers.get("Cache-Control")?.includes("no-store")))
      )
        throw Error("未收到预期文件故障");
      return { busy, ms: Math.round(performance.now() - start) };
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  const times = [],
    ends = [];
  for (let i = 0; i < 10; i++) {
    let begin = performance.now();
    if (JSON.stringify(await members(1)) !== JSON.stringify(pages[0])) throw Error("成员不一致");
    ends.push(performance.now() - start);
    times.push(Math.round(performance.now() - begin));
    begin = performance.now();
    const { context } = await business("me/bootstrap");
    if (context.domain !== "TENANT" || String(context.tenantId) !== "810000")
      throw Error("租户不一致");
    ends.push(performance.now() - start);
    times.push(Math.round(performance.now() - begin));
  }
  const responses = await files;
  const fileMs = responses.map((r) => r.ms);
  const slowMs = responses.filter((r) => !r.busy).map((r) => r.ms);
  const busyMs = responses.filter((r) => r.busy).map((r) => r.ms);
  const first = performance
    .getEntriesByType("resource")
    .find((e) => e.initiatorType === "fetch" && e.name.includes("/tenant/members?"));
  if (!first?.requestStart || !first.responseStart) throw Error("缺少首个成员请求计时");
  const protocol = [
    ...new Set(
      performance
        .getEntriesByType("resource")
        .filter((e) => e.initiatorType === "fetch" && e.name.includes("/api/"))
        .map((e) => e.nextHopProtocol),
    ),
  ];
  return {
    count,
    protocol,
    firstMember: {
      beforeSendMs: Math.round(first.requestStart - first.fetchStart),
      waitingForResponseMs: Math.round(first.responseStart - first.requestStart),
    },
    fileMs,
    businessMs: times,
    slowMs,
    busyMs,
    beforeFirstSlow: ends.filter((t) => t < Math.min(...slowMs)).length,
    beforeFirstFile: ends.filter((t) => t < Math.min(...fileMs)).length,
  };
}

async function probeMembers(page) {
  const batches = [];
  const finished = new Set();
  const complete = (request) => finished.add(request);
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/thumbnails/batch")) batches.push(request);
  });
  page.on("requestfinished", complete);
  page.on("requestfailed", complete);
  const exact = (text) => page.getByText(text, { exact: true });
  const start = Date.now();
  const first = page.waitForRequest((r) => new URL(r.url()).pathname.endsWith("/thumbnails/batch"));
  await exact("成员").last().click();
  await first;
  const steps = [];
  for (const [from, to] of [
    [20, 50],
    [50, 20],
  ]) {
    const begin = Date.now();
    const pending = batches.filter((r) => !finished.has(r));
    assert.ok(pending.length);
    await exact(from + "条/页")
      .first()
      .click();
    const memberResponse = page.waitForResponse((r) => {
      const url = new URL(r.url());
      return (
        url.pathname.endsWith("/tenant/members") && url.searchParams.get("pageSize") === String(to)
      );
    });
    await exact(to + "条/页")
      .last()
      .click();
    const response = await memberResponse;
    assert.equal(response.status(), 200);
    const body = await response.json();
    assert.equal(body.code, "S0200");
    const members = body.data.items.map((item) => item.record);
    const ids = new Set(members.map((record) => record.avatar.refId));
    assert.equal(ids.size, to);
    const names = page.locator(".member-name");
    await names.nth(to - 1).waitFor();
    await page.waitForFunction((n) => document.querySelectorAll(".member-name").length === n, to);
    assert.deepEqual(
      (await names.allInnerTexts()).map((name) => name.trim().split("\n").at(-1)),
      members.map((m) => m.displayName),
    );
    // 同一页面扩容时，重叠引用可以继续使用上一批请求。
    const activeRefs = () =>
      new Set(batches.filter((r) => !finished.has(r)).flatMap((r) => r.postDataJSON().refIds));
    const covered = () => [...ids].every((id) => activeRefs().has(id));
    const deadline = Date.now() + 2000;
    while (!covered() && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 25));
    assert.ok(
      covered(),
      "当前可见头像应有在途请求，批大小 " + batches.map((r) => r.postDataJSON().refIds.length),
    );
    steps.push({ to, ms: Date.now() - begin, priorPending: pending.length });
  }
  const protocol = await page.evaluate(() => [
    ...new Set(
      performance
        .getEntriesByType("resource")
        .filter((e) => e.name.includes("/tenant/members?"))
        .map((e) => e.nextHopProtocol),
    ),
  ]);
  assert.ok(protocol.length > 0);
  console.log(
    JSON.stringify({
      protocol,
      steps,
      elapsed: Date.now() - start,
      batches: batches.map((r) => r.postDataJSON().refIds.length),
    }),
  );
}

async function probeTabs(tabs) {
  const first = tabs[0];
  const active = new Set();
  let sent = 0,
    peak = 0;
  const release = (request) => active.delete(request);
  for (const tab of tabs) {
    tab.on("request", (request) => {
      if (!new URL(request.url()).pathname.endsWith("/thumbnails/batch")) return;
      sent++;
      active.add(request);
      peak = Math.max(peak, active.size);
    });
    tab.on("requestfinished", release);
    tab.on("requestfailed", release);
  }
  const start = Date.now();
  const lists = await Promise.all(
    tabs.map(async (tab) => {
      const response = tab.waitForResponse((r) =>
        new URL(r.url()).pathname.endsWith("/tenant/members"),
      );
      await tab.getByText("成员", { exact: true }).last().click();
      const result = await response;
      assert.equal(result.status(), 200);
      const data = await result.json();
      assert.equal(data.code, "S0200");
      assert.equal(new Set(data.data.items.map((i) => i.record.avatar.refId)).size, 20);
      await tab.locator(".member-name").nth(19).waitFor();
      return Date.now() - start;
    }),
  );
  const slots = () =>
    first.evaluate(async () => {
      const state = await navigator.locks.query();
      const count = (rows) =>
        rows.filter((lock) => lock.name.startsWith("ingot:thumbnail:")).length;
      return { held: count(state.held), pending: count(state.pending) };
    });
  const busy = await slots();
  await first.waitForTimeout(2900);
  const after = await slots();
  const protocol = await first.evaluate(
    () =>
      performance.getEntriesByType("resource").find((e) => e.name.includes("/tenant/members?"))
        ?.nextHopProtocol,
  );
  console.log(JSON.stringify({ protocol, lists, busy, after, peak, sent, active: active.size }));
  assert.equal(busy.held, 2);
  assert.ok(busy.pending >= tabs.length - 2);
  assert.equal(peak, 2);
  assert.deepEqual(after, { held: 0, pending: 0 });
  assert.equal(active.size, 0);
}
