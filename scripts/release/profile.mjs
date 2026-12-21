import { createHash, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { parse } from "yaml";

export const names = { platform: "admin-platform", tenant: "admin" };
export function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function trustInput(policy, environment) {
  const { roots, minimumGeneration: minimum } = policy;
  check(
    Object.keys(policy).sort().join() === "environment,minimumGeneration,roots" &&
      policy.environment === environment &&
      Number.isSafeInteger(minimum) &&
      minimum >= 1 &&
      Array.isArray(roots) &&
      [1, 2].includes(roots.length) &&
      new Set(roots).size === roots.length,
    "frontendTrust 环境、根集合或最低世代不匹配",
  );
  const encoded = roots.map((root) => {
    const der = Buffer.from(root, "base64");
    check(
      der.length === 91 &&
        der.toString("base64") === root &&
        createPublicKey({ key: der, type: "spki", format: "der" }).asymmetricKeyDetails
          ?.namedCurve === "prime256v1",
      "需要标准 Base64 P-256 SPKI",
    );
    return der.toString("base64url");
  });
  return ["ingot-h2-v1", environment, minimum, ...encoded].join(":");
}

export function profile(args, env = process.env) {
  const profile = args.profile ?? env.INGOT_PROFILE ?? args.env ?? env.INGOT_ENV;
  const environment =
    args.env ?? env.INGOT_ENV ?? (["test", "prod"].includes(profile) ? profile : undefined);
  check(
    /^[a-z0-9][a-z0-9_-]{0,48}$/.test(profile ?? "") && ["test", "prod"].includes(environment),
    "请选择 --profile test/prod 或 --profile 客户名 --env test/prod",
  );
  const file = resolve(
    args.config ??
      env.INGOT_WEB_CONFIG ??
      resolve(
        env.INGOT_ENV_ROOT ?? "../ingot-env",
        profile === environment ? "" : profile,
        environment,
        "frontend.yaml",
      ),
  );
  const input = parse(readFileSync(file, "utf8"), {
    schema: "core",
    strict: true,
    maxAliasCount: 0,
  });
  check(
    input.profile === profile &&
      input.environment === environment &&
      (!env.INGOT_ENV || env.INGOT_ENV === environment) &&
      (!env.INGOT_PROFILE || env.INGOT_PROFILE === profile) &&
      (!["test", "prod"].includes(profile) || profile === environment),
    "环境或站点与配置不匹配",
  );
  const { build, ingress } = input;
  const mode = ingress.mode;
  const tlsModes = {
    STANDALONE: ["PRIVATE_CA", "IMPORT"],
    EXTERNAL: ["EXTERNAL"],
    NGINX_PROXY: ["ACME", "PROXY_CERT"],
  };
  check(["STANDALONE", "EXTERNAL", "NGINX_PROXY"].includes(mode), "入口模式无效");
  check(tlsModes[mode].includes(ingress.tls?.mode), "证书与入口模式不匹配");
  check(!env.INGOT_INGRESS_MODE || env.INGOT_INGRESS_MODE === mode, "入口模式与 CI 配置不匹配");
  if (mode === "STANDALONE" && ingress.addressType === "IP") {
    const ports = ["platform", "tenant"].map((end) => ingress[end]?.port ?? 443);
    check(
      ports.every((port) => Number.isInteger(port) && port >= 1 && port <= 65535) &&
        ports[0] !== ports[1],
      "同一 IP 需要两个不同的 HTTPS 端口",
    );
  }
  const app = args.app ?? env.INGOT_APP ?? "all";
  check(["all", "platform", "tenant"].includes(app), "--app 应为 all、platform 或 tenant");
  const version = args.version ?? env.INGOT_VERSION ?? build.version;
  const arch = (args.arch ?? env.INGOT_PLATFORM ?? build.platform ?? "linux/amd64").replace(
    /^linux\//,
    "",
  );
  const base = build.baseImage ?? "nginx:1.30-alpine";
  check(
    typeof version === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,36}$/.test(version),
    "构建版本无效",
  );
  check(
    ["arm64", "amd64"].includes(arch) && /^[a-z0-9][a-z0-9.:/@_-]*$/.test(base),
    "架构或 Nginx 基础镜像无效",
  );
  const marker = trustInput(
    JSON.parse(readFileSync(resolve(dirname(file), build.frontendTrust), "utf8")),
    environment,
  );
  const trust = createHash("sha256").update(marker).digest("hex");
  const apps = app === "all" ? Object.keys(names) : [app];
  const registry = input.docker?.registry;
  const namespace = input.docker?.namespace ?? "ingot";
  const offline = args.offline || build.offline === true;
  check(
    build.offline === undefined || typeof build.offline === "boolean",
    "build.offline 需要布尔值",
  );
  const toolsBase =
    env.INGOT_WEB_RUNTIME ??
    build.toolsBaseImage ??
    (offline ? `ingot-web-runtime:1-${arch}` : undefined);
  check(
    toolsBase === undefined ||
      (typeof toolsBase === "string" && /^[a-z0-9][a-z0-9.:/@_-]*$/.test(toolsBase)),
    "工具基础镜像无效",
  );
  return {
    toolsBase,
    profile,
    environment,
    apps,
    arch,
    version,
    base,
    marker,
    trust,
    mode,
    registry,
    namespace,
    offline,
  };
}
