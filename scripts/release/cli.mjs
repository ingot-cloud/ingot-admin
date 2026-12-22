import { parseArgs } from "node:util";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, mkdtempSync, existsSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { stageDeployment, stageProxyTemplates } from "./deployment.mjs";
import { check, names, profile } from "./profile.mjs";
import { checkOfflineBase, run, tree, verifyDist, image, sha, push } from "./artifacts.mjs";

async function main() {
  const {
    values: args,
    positionals: [action, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      ...Object.fromEntries(
        ["profile", "env", "config", "arch", "app", "version", "output"].map((k) => [
          k,
          { type: "string" },
        ]),
      ),
      offline: { type: "boolean" },
      "dry-run": { type: "boolean" },
    },
  });
  check(
    ["check", "build", "docker", "pack", "push"].includes(action) && !extra.length,
    "请选择 check/build/docker/pack/push",
  );
  process.chdir(fileURLToPath(new URL("../..", import.meta.url)));
  const plan = profile(args);
  const { profile: site, apps, arch, version, mode, environment, trust, offline } = plan;
  const deliver = action === "pack" || action === "push";
  const revision = randomBytes(6).toString("hex");
  const target = resolve(
    args.output ?? `output/releases/${site}/${environment}/${version}/${arch}-${revision}`,
  );
  if (action === "push") {
    check(
      !offline &&
        /^[a-z0-9][a-z0-9.-]*(:\d+)?$/.test(plan.registry ?? "") &&
        /^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*$/.test(plan.namespace),
      "推送需要在线模式与合法 registry/namespace",
    );
  }
  process.stdout.write(
    JSON.stringify(
      {
        action,
        site,
        environment,
        version,
        apps,
        arch,
        mode,
        offline,
        toolsBase: plan.toolsBase,
        trust,
        target,
        registry: action === "push" ? plan.registry : undefined,
      },
      null,
      2,
    ) + "\n",
  );
  if (args["dry-run"] || action === "check") return;
  check(!existsSync(target), "输出目录已存在，请更换 --output");
  if (offline && action !== "build") {
    checkOfflineBase(plan.base, arch);
    checkOfflineBase(plan.toolsBase, arch);
  }
  mkdirSync(dirname(target), { recursive: true });
  const temp = mkdtempSync(join(dirname(target), ".ingot-web-"));
  const dir = join(temp, "output");
  mkdirSync(dir);
  try {
    const pnpm = (params, env = process.env) =>
      process.env.npm_execpath
        ? run(process.execPath, [process.env.npm_execpath, ...params], { env })
        : run("pnpm", params, { env });
    if (offline) pnpm(["install", "--offline", "--frozen-lockfile"]);
    pnpm(["build:packages"]);
    pnpm(["build:themes"]);
    const env = {
      ...process.env,
      NODE_ENV: "production",
      INGOT_WEB_DIST: join(temp, "dist"),
      INGOT_WEB_H2: plan.marker,
      VITE_APP_ERROR_IMAGE: "",
    };
    pnpm(
      [
        ...apps.flatMap((n) => ["--filter", `@ingot/${names[n]}-app`]),
        "build",
        "--mode",
        environment === "prod" ? "production" : "test",
      ],
      env,
    );
    const manifest = {
      schema: 3,
      profile: site,
      environment,
      version,
      arch,
      mode,
      trust,
      apps: {},
      images: {},
      action,
    };
    for (const name of apps) {
      const folder = join(dir, name);
      renameSync(join(temp, "dist", name), folder);
      verifyDist(folder, plan.marker);
      manifest.apps[name] = await tree(folder);
    }
    await stageProxyTemplates(dir, manifest);
    if (action !== "build") {
      for (const name of ["tools", ...apps, ...(mode === "STANDALONE" ? ["ingress"] : [])]) {
        manifest.images[name] = await image(
          plan,
          name,
          dir,
          join(temp, "contexts"),
          action,
          revision,
        );
      }
    }
    if (action === "push") push(plan, manifest.images);
    if (deliver) manifest.deployment = await stageDeployment(dir, plan, manifest);
    const file = join(dir, "web.json");
    writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
    const digest = await sha(file);
    writeFileSync(join(dir, "SHA256SUMS"), digest + "  web.json\n");
    renameSync(dir, target);
    if (deliver) process.stdout.write(`deploy.sh SHA-256 ${manifest.deployment["deploy.sh"]}\n`);
    process.stdout.write(`前端制品 ${target}\nweb.json SHA-256 ${digest}\n`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
main().catch((error) => {
  process.stderr.write(error.message + "\n");
  process.exitCode = 1;
});
