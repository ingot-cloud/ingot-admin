import { afterEach, expect, it, vi } from "vitest";
import { computed, effectScope, ref } from "vue";
import type { PolicyDraft } from "@/models/files";
import { usePolicyPreview } from "./usePolicyPreview";

const preview = vi.hoisted(() => vi.fn());
vi.mock("@/api/settings/files", () => ({ PreviewPolicyAPI: preview }));

function result(previewId: string) {
  return {
    data: {
      previewId,
      expiresAt: new Date(Date.now() + 300000).toISOString(),
      affectedFiles: "1",
      affectedShares: "0",
      conflicts: [],
    },
  };
}

function setup() {
  vi.useFakeTimers();
  const scope = effectScope();
  const draft = ref<PolicyDraft>();
  const state = scope.run(() =>
    usePolicyPreview(
      "avatar",
      computed(() => draft.value),
    ),
  )!;
  return { draft, ...state, scope };
}

afterEach(() => {
  vi.useRealTimers();
  preview.mockReset();
});

it("只检查停止输入后的最新草稿，忽略被取消请求的迟到结果", async () => {
  const { draft, impact, scope } = setup();
  let finish!: (value: ReturnType<typeof result>) => void;
  preview.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  preview.mockResolvedValueOnce(result("latest"));
  draft.value = { expectedVersion: "1", name: "甲" };
  await vi.advanceTimersByTimeAsync(300);
  draft.value = { expectedVersion: "1", name: "甲乙" };
  await vi.advanceTimersByTimeAsync(499);
  expect(preview).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(preview).toHaveBeenCalledWith("avatar", draft.value, expect.any(AbortSignal));
  const signal = preview.mock.calls[0]![2] as AbortSignal;
  draft.value = { expectedVersion: "1", name: "甲乙丙" };
  expect(signal.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(500);
  finish(result("late"));
  await vi.advanceTimersByTimeAsync(0);
  expect(impact.value?.previewId).toBe("latest");
  draft.value = undefined;
  expect(impact.value).toBeUndefined();
  await vi.advanceTimersByTimeAsync(301000);
  expect(preview).toHaveBeenCalledTimes(2);
  scope.stop();
});

it("预览到期后自动重新检查，关闭抽屉取消定时任务", async () => {
  const { draft, impact, scope } = setup();
  preview.mockImplementation(() => Promise.resolve(result("preview-" + Date.now())));
  draft.value = { expectedVersion: "2", trashDays: 14 };
  await vi.advanceTimersByTimeAsync(500);
  const first = impact.value?.previewId;
  expect(first).toBeTruthy();
  await vi.advanceTimersByTimeAsync(300000);
  expect(impact.value).toBeUndefined();
  await vi.advanceTimersByTimeAsync(500);
  expect(impact.value?.previewId).toBeTruthy();
  expect(impact.value?.previewId).not.toBe(first);
  draft.value = { expectedVersion: "2", trashDays: 15 };
  expect(impact.value).toBeUndefined();
  scope.stop();
  await vi.advanceTimersByTimeAsync(301000);
  expect(preview).toHaveBeenCalledTimes(2);
});
