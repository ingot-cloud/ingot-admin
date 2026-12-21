// 构建一次性租户站点。独立挂载真实 InAvatar 和同一宿主的请求栈，不改变生产分页、认证或 API。
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "vite";

const root = resolve("apps/admin");
const outDir = mkdtempSync(join(tmpdir(), "ingot-avatar-site-"));
const entry = resolve(root, "src/main.ts");
const hook = `
import { h as create, render as renderGrid } from "vue";
import { InAvatar, useFileImageScope } from "@ingot/admin-core";
if (location.origin === "https://127.0.0.1:19504") {
  const grid = document.createElement("section");
  grid.id = "fc-test-grid";
  grid.style.cssText = "position:fixed;top:0;left:0;z-index:9999;display:grid;grid-template-columns:repeat(20,64px);background:white";
  document.body.append(grid);
  window.renderAvatars = rows => {
    renderGrid(null, grid);
    if (!rows.length) return;
    renderGrid(create({ setup(){
      useFileImageScope();
      return () => rows.map(({name,refId,version}) =>
        create(InAvatar,{key:refId,name,src:{refId,version},size:64,showName:false}));
    }}),grid);
  };
}
`;
let installed = false;
process.chdir(root);
await build({
  root,
  build: { outDir, emptyOutDir: false },
  plugins: [
    {
      name: "file-center-isolated-fixture",
      enforce: "pre",
      transform(code, id) {
        if (id !== entry) return;
        installed = true;
        return code + hook;
      },
    },
  ],
});
assert.ok(installed);
console.log(outDir);
