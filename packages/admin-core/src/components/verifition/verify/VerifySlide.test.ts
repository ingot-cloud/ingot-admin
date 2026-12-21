// @vitest-environment jsdom
import { createApp, h, nextTick } from "vue";
import { beforeEach, expect, it, vi } from "vitest";
import VerifySlide from "./VerifySlide.vue";

const check = vi.hoisted(() => vi.fn());
const request = vi.hoisted(() =>
  vi.fn((_url: string, _data: unknown, _signal: AbortSignal) => new Promise<unknown>(() => {})),
);
vi.mock("../api/index", () => ({ reqGet: request, reqCheck: check }));
beforeEach(() => {
  request.mockClear();
  check.mockReset();
});

it("重复打开安全验证均渲染滑块，关闭撤销拉图并移除同一组全局监听", async () => {
  const add = vi.spyOn(window, "addEventListener");
  const remove = vi.spyOn(window, "removeEventListener");
  try {
    for (let i = 0; i < 2; i++) {
      const host = document.createElement("div");
      const app = createApp({
        render: () =>
          h(VerifySlide, { type: "2", captchaType: "blockPuzzle", captchaGetUrl: "/vc/image" }),
      });
      app.mount(host);
      try {
        await nextTick();
        expect(host.querySelector(".verify-move-block")).toBeTruthy();
        expect(request).toHaveBeenCalledTimes(i + 1);
      } finally {
        app.unmount();
      }
      expect(request.mock.calls[i][2].aborted).toBe(true);
      for (const name of ["touchmove", "mousemove", "touchend", "mouseup"]) {
        const listeners = add.mock.calls.filter(([event]) => event === name);
        expect(listeners).toHaveLength(i + 1);
        expect(remove).toHaveBeenCalledWith(name, listeners[i][1]);
      }
    }
  } finally {
    vi.restoreAllMocks();
  }
});

it.each([true, false])("验码结果只在当前弹窗立即生效，仍然挂载 %s", async (active) => {
  // 纯组件桩，没有真实验证码或网络。冻结时钟，确保成功回调不再依赖动画计时器。
  vi.useFakeTimers();
  const checked = Promise.withResolvers<unknown>();
  request.mockResolvedValueOnce({ data: { repCode: "0000", repData: { token: "fixture" } } });
  check.mockReturnValueOnce(checked.promise);
  const onSuccess = vi.fn();
  const host = document.createElement("div");
  const app = createApp({
    render: () =>
      h(VerifySlide, {
        type: "2",
        captchaType: "blockPuzzle",
        vcScope: "test",
        scopeParam: "scope",
        passTokenParam: "pass",
        onSuccess,
      }),
  });
  app.mount(host);
  try {
    await nextTick();
    host.querySelector(".verify-move-block")!.dispatchEvent(new MouseEvent("mousedown"));
    window.dispatchEvent(new MouseEvent("mouseup"));
    expect(check).toHaveBeenCalledTimes(1);
    if (!active) app.unmount();
    checked.resolve({ data: { pass: "unit", scope: "test" } });
    await nextTick();
    expect(onSuccess).toHaveBeenCalledTimes(active ? 1 : 0);
    if (active) expect(onSuccess).toHaveBeenCalledWith({ passToken: "unit", scope: "test" });
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    if (active) app.unmount();
    vi.useRealTimers();
  }
});
