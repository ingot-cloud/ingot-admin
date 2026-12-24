import { describe, expect, it, vi } from "vitest";
import { renderHelpMarkdown } from "../../../../../plugins/help/src/markdown";
vi.mock("@ingot/help-plugin", async () => ({
  createStaticHelpProvider: (await import("../../../../../plugins/help/src/content/static"))
    .createStaticHelpProvider,
  commonHelpContent: (await import("../../../../../plugins/help/src/content/common"))
    .commonHelpContent,
}));
const provider = (await import("../content")).default;

describe("租户端实际静态说明", () => {
  it("22篇仅包含common和tenant，页面绑定和所有图文引用可读", async () => {
    const catalog = await provider.catalog(),
      summaries = catalog.categories.flatMap((category) => category.articles);
    expect(catalog.domain).toBe("TENANT");
    expect(summaries).toHaveLength(22);
    expect(catalog.pageBindings).toHaveLength(12);
    await expect(provider.article("platform-file-center")).rejects.toThrow("当前端没有");
    expect((await provider.search("分片与续传", undefined, 1, 20)).total).toBe(0);
    expect(summaries.every((article) => /^(common|tenant)-/.test(article.id))).toBe(true);
    const ids = new Set(summaries.map((article) => article.id));
    for (const summary of summaries) {
      const article = await provider.article(summary.id);
      expect(article.markdown).toContain("{#");
      expect(article.relatedArticles.every((related) => ids.has(related.id))).toBe(true);
      const blocks = renderHelpMarkdown(article, ids);
      expect(blocks.filter((block) => block.kind === "image")).toHaveLength(article.assets.length);
      expect(article.toc.map((heading) => heading.id)).toEqual([
        "purpose",
        "before-start",
        "entry",
        "fields",
        "steps",
        "result",
        "faq",
      ]);
      for (const asset of article.assets) {
        expect(asset.caption).toContain("非页面截图");
        expect(await provider.image(asset.id)).toContain("tenant-");
        expect(await provider.image(asset.thumbnailAssetId)).toContain("tenant-");
      }
    }
    await expect(provider.article("platform-jwt-keys")).rejects.toThrow("当前端没有");
    await expect(provider.article("platform-accounts")).rejects.toThrow("当前端没有");
  });
  it("组织操作审计沿用原文章标识，支持按新旧名称检索", async () => {
    for (const term of ["组织操作审计", "组织授权审计"]) {
      const { items } = await provider.search(term, undefined, 1, 20);
      expect(items.map((item) => item.article.id)).toContain("tenant-authorization-audit");
    }
    const article = await provider.article("tenant-authorization-audit");
    expect(article.title).toBe("查询组织操作审计");
    expect(article.markdown).toContain("安全与合规 → 组织操作审计");
  });
  it("本地搜索正常且平台专属词不会影响总数", async () => {
    const results = await provider.search("导入", undefined, 1, 50);
    expect(results.items.map((item) => item.article.id)).toEqual(
      expect.arrayContaining(["tenant-member-workbook", "tenant-department-workbook"]),
    );
    expect((await provider.search("OAuth客户端", undefined, 1, 20)).total).toBe(0);
  });
});
