import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  symlinkSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";
import { stageDeployment, stageProxyTemplates } from "./deployment.mjs";
import { profile, trustInput } from "./profile.mjs";
import { checkOfflineBase, sha, tree, verifyDist } from "./artifacts.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "ingot-web-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const roots = [publicKey.export({ type: "spki", format: "der" }).toString("base64")];
  const policy = { environment: "test", minimumGeneration: 13, roots };
  const config = join(dir, "frontend.yaml");
  writeFileSync(join(dir, "trust.json"), JSON.stringify(policy));
  writeFileSync(
    config,
    JSON.stringify({
      profile: "west",
      environment: "test",
      build: { version: "1.2.3", frontendTrust: "trust.json", platform: "linux/arm64" },
      ingress: { mode: "STANDALONE", tls: { mode: "PRIVATE_CA" } },
    }),
  );
  return { dir, policy, args: { profile: "west", env: "test", config } };
}

test("自定义站点选择单端、双端及目标架构，拒绝环境或 CI 入口混用", (t) => {
  const { args } = fixture(t);
  const site = profile(args, {});
  assert.deepEqual(site.apps, ["platform", "tenant"]);
  assert.equal(site.arch, "arm64");
  assert.deepEqual(profile({ ...args, app: "tenant", arch: "amd64" }, {}).apps, ["tenant"]);
  assert.throws(() => profile({ ...args, arch: "x86" }, {}));
  assert.throws(() => profile(args, { INGOT_ENV: "prod" }));
  assert.throws(() => profile(args, { INGOT_INGRESS_MODE: "EXTERNAL" }));
  assert.throws(() => profile({ ...args, profile: "../west" }, {}));
});

test("拒绝错环境、重复根、非标准公钥及世代降至零", (t) => {
  const { policy } = fixture(t);
  assert.throws(() => trustInput(policy, "prod"));
  for (const fields of [
    { minimumGeneration: 0 },
    { roots: ["zz"] },
    { roots: policy.roots.concat(policy.roots) },
    { secret: "value" },
  ]) {
    assert.throws(() => trustInput({ ...policy, ...fields }, "test"));
  }
});

test("离线基础镜像按目标架构核验，默认架构缺失时查询指定平台", () => {
  const base = "nginx:1.30-alpine";
  const calls = [];
  const inspect = (cmd, args) => {
    assert.equal(cmd, "docker");
    assert.deepEqual(args.slice(0, 2), ["image", "inspect"]);
    assert.deepEqual(args.slice(-3), [base, "--format", "{{.Architecture}}"]);
    calls.push(args.slice(2, -3));
    return args.includes("--platform") ? "amd64" : "";
  };
  checkOfflineBase(base, "amd64", inspect);
  assert.deepEqual(calls, [[], ["--platform", "linux/amd64"]]);
  assert.throws(() => checkOfflineBase(base, "arm64", inspect), /架构/);
  let nativeCalls = 0;
  checkOfflineBase(base, "arm64", () => {
    nativeCalls++;
    return "arm64";
  });
  assert.equal(nativeCalls, 1);
});

test("只允许唯一的运行时信任输入，拒绝混入私钥、其他根、软链", async (t) => {
  const { dir, policy } = fixture(t);
  const js = join(dir, "entry.js");
  const marker = trustInput(policy, "test");
  const data = JSON.stringify(marker) + '.split(":")';
  writeFileSync(join(dir, "index.html"), "index");
  // 站点输入独立于发布目录
  rmSync(join(dir, "trust.json"));
  writeFileSync(js, data);
  verifyDist(dir, marker);
  const digest = await tree(dir);
  for (const bad of [
    marker,
    data + data,
    data + "-----BEGIN PRIVATE KEY-----",
    data + fixture(t).policy.roots[0],
  ]) {
    writeFileSync(js, bad);
    assert.throws(() => verifyDist(dir, marker));
  }
  assert.notEqual(await tree(dir), digest);
  symlinkSync(js, join(dir, "link"));
  await assert.rejects(tree(dir));
});

test("命令预览不访问 Docker，断网拒绝推送", (t) => {
  const { args } = fixture(t);
  const launch = (action) =>
    spawnSync(
      process.execPath,
      [
        "scripts/release/cli.mjs",
        action,
        "--config",
        args.config,
        "--profile",
        "west",
        "--env",
        "test",
        "--offline",
        "--dry-run",
      ],
      { env: { PATH: "" }, encoding: "utf8" },
    );
  const result = launch("pack");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).offline, true);
  assert.notEqual(launch("push").status, 0);
});

test("两端 CI 配置使用同一发布任务", () => {
  for (const [app, target] of [
    ["admin", "tenant"],
    ["admin-platform", "platform"],
  ]) {
    const ci = parse(readFileSync(`apps/${app}/.gitlab-ci.yml`, "utf8"));
    assert.equal(ci.variables.INGOT_APP, target);
    assert.equal(ci.include[0].local, "/.gitlab-ci.yml");
  }
  const ci = parse(readFileSync(".gitlab-ci.yml", "utf8"));
  assert.deepEqual(ci["web-deploy"].needs, ["web-release"]);
  assert.match(ci["web-deploy"].script.join("\n"), /deploy\/web\/deploy\.sh apply/);
  assert.doesNotMatch(ci["web-deploy"].script.join("\n"), /\/opt\/ingot\/web/);
  assert.equal(ci["web-deploy"].rules[0].when, "manual");
});

test("独立部署入口引导第一个工具镜像，离线和在线都不分发宿主机依赖", async (t) => {
  const { dir, args } = fixture(t);
  const plan = profile(args, {});
  for (const action of ["pack", "push"]) {
    const target = join(dir, action);
    mkdirSync(target);
    const image = {
      local: "ingot-web-tools:test",
      id: "sha256:id",
      imageId: "sha256:config",
      sha256: "archive",
    };
    if (action === "push") image.digest = "example.test/tools@sha256:ref";
    const files = await stageDeployment(target, plan, { action, images: { tools: image } });
    assert.deepEqual(Object.keys(files).sort(), [
      "README.md",
      "deploy.sh",
      "frontend.example.yaml",
      "images.tsv",
    ]);
    const sample = parse(readFileSync(join(target, "frontend.example.yaml"), "utf8"));
    assert.equal(sample.profile, args.profile);
    assert.equal(sample.build.platform, "linux/arm64");
    for (const name of Object.keys(files)) assert.equal(files[name], await sha(join(target, name)));
    const index = readFileSync(join(target, "images.tsv"), "utf8");
    assert.equal(
      index,
      [
        "tools",
        action,
        "arm64",
        image.digest ?? image.local,
        image.id,
        image.imageId,
        image.sha256,
      ].join("\t") + "\n",
    );
    const script = readFileSync(join(target, "deploy.sh"), "utf8");
    assert.doesNotMatch(script, /python3|docker\.sock|--privileged/);
    assert.match(script, /--pull=never/);
  }
});

test("工具基础镜像按目标架构选择并拒绝 Dockerfile 注入", (t) => {
  const { args } = fixture(t);
  assert.equal(profile({ ...args, offline: true }, {}).toolsBase, "ingot-web-runtime:1-arm64");
  assert.equal(
    profile({ ...args, arch: "amd64", offline: true }, {}).toolsBase,
    "ingot-web-runtime:1-amd64",
  );
  assert.equal(
    profile(args, { INGOT_WEB_RUNTIME: "example.test/base:1" }).toolsBase,
    "example.test/base:1",
  );
  assert.throws(() => profile(args, { INGOT_WEB_RUNTIME: "example.test/base:1\nRUN false" }));
});

test("入口在调用 Docker 之前拒绝未核准清单、被改写的镜像索引和工具 TAR", async (t) => {
  const { dir, args } = fixture(t);
  const target = join(dir, "web package");
  mkdirSync(join(target, "images"), { recursive: true });
  const file = join(target, "web.json");
  const id = "sha256:" + "1".repeat(64);
  const manifest = {
    schema: 3,
    action: "pack",
    images: { tools: { local: "ingot-web-tools:test", id, imageId: id, sha256: "2".repeat(64) } },
  };
  manifest.deployment = await stageDeployment(target, profile(args, {}), manifest);
  writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
  const expected = await sha(file);
  const launch = (hash) =>
    spawnSync("bash", [join(target, "deploy.sh"), "load", "--sha256", hash], {
      encoding: "utf8",
      env: { PATH: dir + ":" + process.env.PATH },
    });
  // 本测试不接触 Docker 引擎。
  const marker = join(dir, "docker-called");
  writeFileSync(join(dir, "docker"), '#!/bin/sh\ntouch "' + marker + '"\nexit 1\n', {
    mode: 0o755,
  });
  const reject = (hash, pattern) => {
    const result = launch(hash);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, pattern);
    assert.equal(existsSync(marker), false);
  };
  reject("0".repeat(64), /web\.json/);
  writeFileSync(join(target, "images/tools.tar"), "changed");
  reject(expected, /tools\.tar/);
  writeFileSync(join(target, "images.tsv"), "changed");
  reject(expected, /images\.tsv/);
});

test("文件代理脚本和模板随包核验，普通同源代理保留关闭状态", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ingot-proxy-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const manifest = {};
  await stageProxyTemplates(dir, manifest);
  const nginx = join(dir, "nginx");
  for (const name of [
    "file.h1.conf",
    "file.locations.conf",
    "file-entry.js",
    "edge.inc",
    "file.private.conf.template",
    "tools/render_file_pool.py",
    "tools/site_profile.py",
  ]) {
    assert.ok(existsSync(join(nginx, name)));
  }
  assert.equal(manifest.nginx, await tree(nginx));
  assert.match(
    readFileSync(join(dir, "proxy/application.locations.conf"), "utf8"),
    /location \/files\/ \{ return 404;/,
  );
  writeFileSync(join(nginx, "tools/render_file_pool.py"), "changed");
  assert.notEqual(manifest.nginx, await tree(nginx));
});
