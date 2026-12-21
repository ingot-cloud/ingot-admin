/** 代理 2 秒无响应时拒绝，额外留出网络和错误正文处理时间。 */
export const THUMBNAIL_TIMEOUT_MS = 2500;

/** 只调度一次网络收发。挑战交互在收发结束后执行，重发必须重新排队。 */
export type ThumbnailDispatch = <T>(send: (signal: AbortSignal) => Promise<T>) => Promise<T>;

/** 同源标签页共用两个名额。锁只负责排队，不传递身份、引用或内容。 */
export async function withThumbnailSlot<T>(
  parent: AbortSignal,
  deadline: number,
  send: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  parent.throwIfAborted();
  parent.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, Math.max(0, deadline - performance.now()));
  try {
    const run = async () => {
      // 后台标签页的定时器可能被延迟，取得名额时再次核对单调时钟。
      if (performance.now() >= deadline) cancel();
      signal.throwIfAborted();
      const result = await send(signal);
      if (performance.now() >= deadline) cancel();
      signal.throwIfAborted();
      return result;
    };
    const locks = globalThis.navigator?.locks;
    if (!locks) return await run();
    // 优先占用空闲槽，两个都忙时可取消地等待。不得在锁内等待另一把锁。
    for (const slot of [0, 1]) {
      signal.throwIfAborted();
      const result = await locks.request(
        "ingot:thumbnail:" + slot,
        { ifAvailable: true },
        async (lock) => (lock ? { value: await run() } : undefined),
      );
      if (result) return result.value;
    }
    return await locks.request("ingot:thumbnail:0", { signal }, run);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener("abort", cancel);
  }
}
