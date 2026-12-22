import { describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import {
  CreateStorageAPI,
  UpdateStorageAPI,
  SetStorageQuotaAPI,
  StorageQuotasAPI,
} from "@/api/settings/files";
import type { Storage } from "@/models/files";
import {
  storagePatch,
  quotaInput,
  validAlias,
  validBytes,
  usePager,
  useStorageRights,
} from "./useOps";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }));
const granted = ref(true);
const unavailable = ref(false);
vi.mock("@ingot/admin-core", async (original) => ({
  ...(await original<typeof import("@ingot/admin-core")>()),
  request: api,
  useCapabilities: () => ({ unavailable, hasAction: () => granted.value }),
}));

const row: Storage = {
  id: "default",
  version: "3",
  name: "默认空间",
  driver: "MINIO",
  configRef: "primary",
  status: "ACTIVE",
  usedBytes: 21,
  quotaBytes: 1024,
  operations: ["iam-platform:file-storage:quota"],
};
const base = "/api/file/v1/platform";
const options = { headers: { "Idempotency-Key": "op" } };
describe("空间与归属配额", () => {
  it("启用、页面和逐项权限须同时满足", () => {
    const can = useStorageRights();
    expect(can(row, "quota")).toBe(true);
    expect(can(row, "update")).toBe(false);
    expect(can({ ...row, operations: [] }, "quota")).toBe(false);
    unavailable.value = true;
    expect(can(row, "quota")).toBe(false);
    unavailable.value = false;
    granted.value = false;
    expect(can(row, "quota")).toBe(false);
    granted.value = true;
  });
  it("别名不接受路径、地址、保留值和过长输入", () => {
    expect(validAlias("archive_02")).toBe(true);
    for (const value of [
      "",
      "primary",
      "https://bucket",
      "a/b",
      "../abc",
      "a?token=1",
      "a".repeat(65),
    ])
      expect(validAlias(value)).toBe(false);
    const body = {
      name: "归档",
      driver: "RUSTFS" as const,
      configRef: "archive",
      reason: "归档准备",
    };
    CreateStorageAPI(body, "op");
    expect(api.post).toHaveBeenCalledWith(base + "/storages", body, options);
  });
  it("未修改、清空、零容量互相独立，版本始终来自原行", () => {
    const patch = storagePatch(row, "更名", "ACTIVE", 1024, " 调整 ");
    expect(patch).toEqual({ name: "更名", reason: "调整", expectedVersion: "3" });
    expect(storagePatch(row, row.name, "DRAINING", undefined, "排空")).toEqual({
      status: "DRAINING",
      quotaBytes: null,
      expectedVersion: "3",
      reason: "排空",
    });
    expect(storagePatch(row, row.name, "ACTIVE", 0, "限制")).toMatchObject({ quotaBytes: 0 });
    UpdateStorageAPI(row.id, patch, "op");
    expect(api.patch).toHaveBeenCalledWith(base + "/storages/default", patch, options);
    expect(() => UpdateStorageAPI("../", patch, "op")).toThrow();
    expect(validBytes(0)).toBe(true);
    for (const value of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, null, undefined])
      expect(validBytes(value)).toBe(false);
  });
  it("平台省略组织，首次版本为字符串零，分页和取消信号透传", () => {
    expect(quotaInput({ version: "0" }, 100, "首次")).toEqual({
      expectedVersion: "0",
      limitBytes: 100,
      reason: "首次",
    });
    const body = quotaInput({ tenantId: "42", version: "7" }, 2048, "调整");
    SetStorageQuotaAPI(row.id, body, "op");
    expect(api.put).toHaveBeenCalledWith(
      base + "/storages/default/quota",
      { tenantId: "42", limitBytes: 2048, expectedVersion: "7", reason: "调整" },
      options,
    );
    const { signal } = new AbortController();
    const q = { storageId: "default", tenantId: "42", page: 2, pageSize: 20 };
    StorageQuotasAPI(q, signal);
    expect(api.get).toHaveBeenCalledWith(base + "/quotas", q, { signal, feedback: "silent" });
  });
  it("末页收缩后按最新总数回到有效页", async () => {
    const scope = effectScope();
    const total = ref("45");
    const pager = usePager();
    scope.run(() => pager.track(() => total.value));
    pager.current({ type: "current", value: 3 });
    total.value = "39";
    await nextTick();
    expect(pager.params.value.page).toBe(2);
    pager.resize({ type: "size", value: 50 });
    expect(pager.params.value).toEqual({ page: 1, pageSize: 50 });
    scope.stop();
  });
});
