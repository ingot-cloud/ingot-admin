import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  readFileSync,
  readdirSync,
  lstatSync,
  writeFileSync,
  cpSync,
  mkdirSync,
  createReadStream,
} from "node:fs";
import { resolve, join } from "node:path";
import { check } from "./profile.mjs";

export function run(cmd, args, { env = process.env, capture = false } = {}) {
  const result = spawnSync(cmd, args, {
    env,
    encoding: "utf8",
    stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
  });
  if (result.error) throw result.error;
  check(result.status === 0, `${cmd} ${args[0]} 执行失败`);
  return result.stdout?.trim();
}
export function checkOfflineBase(base, arch, execute = run) {
  // Docker Desktop 本地多架构索引在非原生架构下可能不返回默认 Architecture。
  const inspect = (...platform) =>
    execute("docker", ["image", "inspect", ...platform, base, "--format", "{{.Architecture}}"], {
      capture: true,
    });
  check(
    inspect() === arch || inspect("--platform", `linux/${arch}`) === arch,
    "断网构建需预载匹配架构的基础镜像",
  );
}

export async function sha(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
export async function tree(path) {
  const hash = createHash("sha256");
  for (const rel of readdirSync(path, { recursive: true }).sort()) {
    const file = join(path, rel);
    const stat = lstatSync(file);
    if (stat.isDirectory()) continue;
    check(stat.isFile(), "发布目录含有链接或特殊文件");
    hash.update(rel.replaceAll("\\", "/") + "\0" + (await sha(file)) + "\n");
  }
  return hash.digest("hex");
}
export function verifyDist(dir, marker) {
  const roots = marker.split(":").slice(3);
  let count = 0;
  check(lstatSync(join(dir, "index.html")).isFile(), "缺少前端 index.html");
  for (const rel of readdirSync(dir, { recursive: true })) {
    if (!/\.(?:[cm]?js|json|map|html|svg|css|pem|key|txt)$/.test(rel)) continue;
    const body = readFileSync(join(dir, rel), "utf8");
    check(
      !/PRIVATE KEY-----|CRYPTO_HYBRID_PRIVATE_KEY_|MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEH|MHcCAQEE|MII[A-Za-z0-9_+/-]{2,4}IBADANBgkqhkiG9w0BAQE/.test(
        body,
      ),
      "前端包含敏感材料",
    );
    for (const key of body.match(/MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE[A-Za-z0-9_+/=-]{86,88}/g) ??
      []) {
      check(roots.includes(key), "前端混入其他信任根");
    }
    if (rel.endsWith(".map") || !body.includes("ingot-h2-v1:")) continue;
    check(
      rel.endsWith(".js") &&
        new RegExp('(["\x27\x60])' + marker + '\\1\\.split\\((["\x27\x60]):\\2\\)').test(body) &&
        body.split("ingot-h2-v1:").length === 2,
      "h2 构建输入不匹配",
    );
    count++;
  }
  check(count === 1, "缺少唯一 h2 信任输入");
}

function nginxContext(input, name, dir) {
  mkdirSync(input, { recursive: true });
  if (name === "ingress") mkdirSync(join(input, "dist"));
  else cpSync(join(dir, name), join(input, "dist"), { recursive: true });
  cpSync(join(dir, "nginx/Dockerfile"), join(input, "Dockerfile"));
  const fallback = readFileSync(join(dir, "nginx/app.conf.template"), "utf8")
    .replace("@GUARD@", "")
    .replaceAll("@SECURITY@", "")
    .replace("@UPSTREAM@", "")
    .replace("@MAX_BODY@", "100m")
    .replace("@API@", "return 404;");
  writeFileSync(join(input, "default.conf"), fallback);
}

function toolsContext(input) {
  const tools = join(input, "tools");
  mkdirSync(tools, { recursive: true });
  for (const file of ["web.py", "site_profile.py", "bundle.py", "certificates.py", "compose.py"]) {
    cpSync(join("deploy/web/tools", file), join(tools, file));
  }
  cpSync("deploy/web/Dockerfile", join(input, "Dockerfile"));
}

export async function image(plan, name, dir, context, action, revision) {
  const input = join(context, name);
  const tools = name === "tools";
  if (tools) toolsContext(input);
  else nginxContext(input, name, dir);
  const slug = {
    platform: "admin-platform",
    tenant: "admin",
    ingress: "ingress",
    tools: "web-tools",
  }[name];
  const local = `ingot-${slug}:${plan.profile}-${plan.version}-${plan.arch}-${revision}`;
  const buildArgs = [
    "buildx",
    "build",
    "--platform",
    `linux/${plan.arch}`,
    "--load",
    "--provenance=false",
    ...(tools && !plan.toolsBase ? [] : ["--network=none"]),
    "--pull=false",
    ...(tools && plan.toolsBase ? ["--build-arg", `TOOLS_BASE=${plan.toolsBase}`] : []),
    ...(tools ? [] : ["--build-arg", `NGINX_IMAGE=${plan.base}`]),
    "--label",
    `org.ingot.web=${name}`,
    "--label",
    `org.ingot.trust=${plan.trust}`,
    "--label",
    `org.ingot.payload=${await tree(tools ? input : name === "ingress" ? join(dir, "nginx") : join(dir, name))}`,
    "--tag",
    local,
    resolve(input),
  ];
  run("docker", buildArgs);
  const id = run("docker", ["image", "inspect", local, "--format", "{{.Id}}"], { capture: true });
  const entry = { id, local };
  if (action === "pack" || action === "push") {
    entry.file = `images/${name}.tar`;
    mkdirSync(join(dir, "images"), { recursive: true });
    const file = join(dir, entry.file);
    run("docker", ["save", "-o", file, local]);
    entry.sha256 = await sha(file);
    // Docker Desktop 的本地 Id 可能指向 OCI 索引，另记可跨引擎核验的配置摘要。
    const [saved] = JSON.parse(run("tar", ["-xOf", file, "manifest.json"], { capture: true }));
    const config = saved.Config.match(/^(?:blobs\/sha256\/)?([0-9a-f]{64})(?:\.json)?$/);
    check(config, "镜像配置摘要不可读");
    entry.imageId = "sha256:" + config[1];
  }
  return entry;
}

export function push(plan, images) {
  for (const record of Object.values(images)) {
    const ref = `${plan.registry}/${plan.namespace}/${record.local}`;
    run("docker", ["tag", record.id, ref]);
    run("docker", ["push", ref]);
    const repo = ref.slice(0, ref.lastIndexOf(":"));
    const digs = JSON.parse(
      run("docker", ["image", "inspect", ref, "--format", "{{json .RepoDigests}}"], {
        capture: true,
      }),
    );
    const digest = digs.find((item) => item.startsWith(repo + "@"))?.split("@")[1];
    check(/^sha256:[0-9a-f]{64}$/.test(digest), "镜像推送后缺少仓库摘要");
    record.digest = repo + "@" + digest;
    const manifest = JSON.parse(
      run("docker", ["buildx", "imagetools", "inspect", record.digest, "--raw"], { capture: true }),
    );
    check(manifest.config?.digest === record.imageId, "远端单架构镜像与本地导出配置不符");
  }
}
