import { afterEach, expect, it, vi } from "vitest";
import {
  bindChallengeSolver,
  cancelGatewayChallenges,
  obtainChallengePassToken,
  runGatewayChallenge,
  type ChallengeRequiredData,
} from "./challenge";

const data: ChallengeRequiredData = {
  scope: "files",
  vcType: "image",
  scopeParam: "In-Vc-Scope",
  passTokenParam: "In-Vc-Pass-Token",
  checkPath: "/vc/image/check",
};
afterEach(cancelGatewayChallenges);

it("同身份合并，独立取消，最后等待者退出即关闭弹窗", async () => {
  let active!: AbortSignal;
  const solve = vi.fn((_data: ChallengeRequiredData, signal: AbortSignal) => {
    active = signal;
    return new Promise<string>(() => {});
  });
  bindChallengeSolver(solve);
  const one = new AbortController();
  const two = new AbortController();
  const a = obtainChallengePassToken(data, { identity: "a", signal: one.signal });
  const b = obtainChallengePassToken(data, { identity: "a", signal: two.signal });
  await vi.waitFor(() => expect(solve).toHaveBeenCalledOnce());
  one.abort();
  await expect(a).rejects.toThrow();
  expect(active.aborted).toBe(false);
  two.abort();
  await expect(b).rejects.toThrow();
  expect(active.aborted).toBe(true);
});

it("同 scope 不跨身份等待，撤销排队不打开第二个弹窗，旧结果不能交付", async () => {
  let late!: (value: string) => void;
  const solve = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<string>((r) => {
          late = r;
        }),
    )
    .mockResolvedValue("new-token");
  bindChallengeSolver(solve);
  const old = obtainChallengePassToken(data, { identity: "old" });
  const other = obtainChallengePassToken(data, { identity: "other" });
  await vi.waitFor(() => expect(solve).toHaveBeenCalledOnce());
  cancelGatewayChallenges();
  const fresh = obtainChallengePassToken(data, { identity: "new" });
  late("stale");
  await Promise.all([expect(old).rejects.toThrow(), expect(other).rejects.toThrow()]);
  await expect(fresh).resolves.toBe("new-token");
  expect(solve).toHaveBeenCalledTimes(2);
});

it("相同 scope 的不同身份分别验码", async () => {
  const solve = vi.fn().mockResolvedValueOnce("a").mockResolvedValueOnce("b");
  bindChallengeSolver(solve);
  const results = await Promise.all(
    ["1", "2"].map((identity) => obtainChallengePassToken(data, { identity })),
  );
  expect(results).toEqual(["a", "b"]);
});

it.each([1, 2])(
  "同身份两个等待者验码成功，每个请求只尝试一次，尊重剩余次数 %i",
  async (remaining) => {
    const solve = vi.fn().mockResolvedValue("one-pass");
    bindChallengeSolver(solve);
    const retry = vi.fn(async (headers: Record<string, string>, count: number) => {
      expect(headers[data.scopeParam]).toBe(data.scope);
      expect(headers[data.passTokenParam]).toBe("one-pass");
      expect(count).toBe(1);
      if (remaining-- <= 0) throw new Error("再次挑战");
      return "ok";
    });
    const start = () =>
      runGatewayChallenge({
        wait: { identity: "same" },
        body: { code: "CHALLENGE_REQUIRED", data },
        status: 412,
        retry,
      });
    const allowed = remaining;
    const results = await Promise.allSettled([start(), start()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(allowed);
    if (allowed === 1)
      expect(results).toContainEqual({ status: "rejected", reason: new Error("再次挑战") });
    expect(solve).toHaveBeenCalledOnce();
    expect(retry).toHaveBeenCalledTimes(2);
  },
);
