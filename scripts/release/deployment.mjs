import { copyFileSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { sha, tree } from "./artifacts.mjs";

const examples = { STANDALONE: "test", NGINX_PROXY: "prod", EXTERNAL: "customer-a" };

export async function stageDeployment(dir, plan, manifest) {
  // 从公开样例生成。现场配置、信任根和私钥均留在包外。
  const sample = parse(readFileSync(`deploy/profiles/${examples[plan.mode]}.example.yaml`, "utf8"));
  sample.profile = plan.profile;
  sample.environment = plan.environment;
  sample.build.version = plan.version;
  sample.build.platform = "linux/" + plan.arch;
  sample.docker.project = "ingot-web-" + plan.profile;
  writeFileSync(join(dir, "frontend.example.yaml"), stringify(sample));
  copyFileSync("deploy/web/README.md", join(dir, "README.md"));
  copyFileSync("deploy/web/deploy.sh", join(dir, "deploy.sh"));
  chmodSync(join(dir, "deploy.sh"), 0o755);

  // 目标机在首次运行工具前只使用 Shell。索引摘要受 web.json 约束。
  const rows = Object.entries(manifest.images).map(([name, img]) =>
    [
      name,
      manifest.action,
      plan.arch,
      img.digest ?? img.local,
      img.id,
      img.imageId,
      img.sha256,
    ].join("\t"),
  );
  writeFileSync(join(dir, "images.tsv"), rows.join("\n") + "\n");
  const files = {};
  for (const name of ["deploy.sh", "README.md", "frontend.example.yaml", "images.tsv"]) {
    files[name] = await sha(join(dir, name));
  }
  return files;
}

export async function stageProxyTemplates(dir, manifest) {
  // 与 Gradle 交接白名单保持一致，忽略部署人员本地的证书和其他文件。
  for (const [src, dst, files] of [
    [
      "same-origin",
      "proxy",
      [
        "nginx-domains.conf",
        "nginx-ip.conf",
        "application.locations.conf",
        "application.security.conf",
        "README.md",
      ],
    ],
    [
      "nginx",
      "nginx",
      [
        "Dockerfile",
        "app.conf.template",
        "ingress.conf.template",
        "api.conf.template",
        "file.h1.conf",
        "file-entry.js",
        "file.locations.conf",
        "file.private.conf.template",
        "edge.inc",
      ],
    ],
  ]) {
    mkdirSync(join(dir, dst));
    for (const file of files) copyFileSync(join("deploy", src, file), join(dir, dst, file));
    if (dst === "nginx") {
      // 随模板一起计算摘要。目标机可离线生成私有入口，工具不进入站点 dist。
      mkdirSync(join(dir, dst, "tools"));
      for (const name of ["render_file_pool.py", "site_profile.py"]) {
        copyFileSync(join("deploy/web/tools", name), join(dir, dst, "tools", name));
      }
    }
    manifest[dst] = await tree(join(dir, dst));
  }
}
