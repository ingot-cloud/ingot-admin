import type { Page } from "@playwright/test";

export async function session(
  page: Page,
  path: string,
  name: string,
  label: string,
  actionCodes: string[],
  cacheFiles = false,
  avatar?: { refId: string; version: string },
) {
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const key = new URL(route.request().url()).pathname;
    const send = (data: unknown) => route.fulfill({ json: { code: "S0200", message: "", data } });
    if (key.endsWith("/auth/me"))
      return send({
        appId: "platform-admin",
        domain: "PLATFORM",
        tenantId: null,
        userId: 1,
        clientId: "in-bff-platform",
        contextVersion: "fc4-v1",
        expiresAt,
      });
    if (key.endsWith("/bootstrap"))
      return send({
        context: { domain: "PLATFORM", accountId: "1", memberId: "101", tenantId: null },
        profile: { memberId: "101", displayName: "测试人员", avatar },
        applications: [{ id: "1", code: "iam-platform", name: "平台" }],
        menus: [
          {
            id: "1",
            applicationId: "1",
            name: "文件中心",
            icon: "ep:folder-opened",
            kind: "DIRECTORY",
            path: "/platform/file-center",
            viewPath: "layout.main",
            routeName: "platform.file.center",
            children: [
              {
                id: "2",
                applicationId: "1",
                name: label,
                kind: "PAGE",
                path,
                viewPath: name,
                routeName: name,
                isCache: cacheFiles,
                children: [],
              },
              ...(cacheFiles
                ? [
                    {
                      id: "3",
                      applicationId: "1",
                      name: "分享管理",
                      kind: "PAGE",
                      path: "/platform/settings/file-shares",
                      viewPath: "platform.settings.file.shares",
                      routeName: "platform.settings.file.shares",
                      children: [],
                    },
                  ]
                : []),
            ],
          },
        ],
        actionCodes,
        version: "1",
        expiresAt,
      });
    if (key === "/api/bff/v1/audits/capabilities") return route.fallback();
    if (key.endsWith("/capabilities")) return send({ actionCodes, version: "1", expiresAt });
    return route.fallback();
  });
}
