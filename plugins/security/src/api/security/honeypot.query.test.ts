import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/vue-query";
import { request } from "@ingot/admin-core";
import { HoneypotEventQueryOptions } from "./honeypot.query";

const identity = vi.hoisted(() => ({ contextEpoch: 2, domain: "PLATFORM", memberId: "1" }));

vi.mock("@ingot/admin-core", async () => ({
  ...(await import("../../../../../packages/admin-core/src/query/keys")),
  ...(await import("../../../../../packages/admin-core/src/query/request")),
  ...(await import("../../../../../packages/admin-core/src/query/snapshot")),
  usePermissions: () => identity,
  request: { get: vi.fn() },
}));

describe("蜜罐命中游标", () => {
  it("初次不传参数，翻页原样发送成对游标与取消信号", async () => {
    const get = vi.mocked(request.get);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const cursorId = "9223372036854775807";
    const cursorReceivedAt = "2026-12-14T00:00:00.123456789Z";
    const url = "/api/security/platform/security/policy/honeypot-events";
    const input = { size: 20, condition: {} };
    get.mockResolvedValueOnce({
      code: "S0200",
      data: {
        items: [],
        hasMore: true,
        nextCursorId: cursorId,
        nextCursorReceivedAt: cursorReceivedAt,
      },
    });
    const first = await client.fetchQuery(HoneypotEventQueryOptions(input));
    expect(get).toHaveBeenCalledWith(
      url,
      undefined,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    get.mockResolvedValueOnce({ code: "S0200", data: { items: [], hasMore: false } });
    const next = HoneypotEventQueryOptions({ ...input, cursor: first.nextCursor });
    expect(next.queryKey.at(-1)).toMatchObject({ contextEpoch: 2, cursorId, cursorReceivedAt });
    expect((await client.fetchQuery(next)).hasMore).toBe(false);
    expect(get).toHaveBeenLastCalledWith(url, { cursorId, cursorReceivedAt }, expect.anything());
    get.mockResolvedValueOnce({ code: "S0200", data: { items: [], hasMore: true } });
    await expect(client.fetchQuery(HoneypotEventQueryOptions(input))).rejects.toThrow("游标");
    client.clear();
  });

  it("切换身份后旧请求迟到不覆盖当前页", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const input = { size: 20, condition: {} };
    const previous = HoneypotEventQueryOptions(input);
    let release!: () => void;
    const delay = new Promise<void>((resolve) => {
      release = resolve;
    });
    const get = vi.mocked(request.get);
    get.mockImplementationOnce(async () => {
      await delay;
      return { code: "S0200", data: { items: [{ eventId: "old" }], hasMore: false } };
    });
    const pending = client.fetchQuery(previous);
    try {
      identity.contextEpoch++;
      const current = HoneypotEventQueryOptions(input);
      expect(current.queryKey).not.toEqual(previous.queryKey);
      get.mockResolvedValueOnce({ code: "S0200", data: { items: [], hasMore: false } });
      await client.fetchQuery(current);
      release();
      await pending;
      expect(client.getQueryData(current.queryKey)?.items).toEqual([]);
    } finally {
      release();
      identity.contextEpoch--;
      client.clear();
    }
  });
});
