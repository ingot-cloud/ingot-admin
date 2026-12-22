import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import { refreshFileImages, useFileImage, useFileImageScope } from "./useFileImage";

const { subscribe, release, clear } = vi.hoisted(() => {
  const release = vi.fn();
  return { subscribe: vi.fn(() => release), release, clear: vi.fn() };
});
vi.mock("./thumbnails", () => ({ thumbnails: { subscribe, clear } }));
vi.mock("@/stores/modules/auth", () => ({
  usePermissions: () => ({ version: "test" }),
  useAuthStore: () => ({}),
}));

afterEach(() => vi.unstubAllGlobals());

it("翻页等待期间禁止旧行重发，复用行与新行都等待新一轮可见性判断", async () => {
  const observers = new Set<() => void>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      notify: () => void;
      constructor(callback: (values: { isIntersecting: boolean }[]) => void) {
        this.notify = () => callback([{ isIntersecting: true }]);
      }
      observe() {
        observers.add(this.notify);
      }
      disconnect() {
        observers.delete(this.notify);
      }
    },
  );
  const Row = defineComponent({
    props: { id: { type: Number, required: true } },
    setup(props) {
      const node = ref<Element>();
      useFileImage(node, ref({ refId: String(props.id), version: "1" }));
      return () => h("span", { ref: node });
    },
  });
  const count = ref(20);
  let scope!: ReturnType<typeof useFileImageScope>;
  const table = mount(
    defineComponent({
      setup() {
        scope = useFileImageScope();
        return () => Array.from({ length: count.value }, (_, id) => h(Row, { key: id, id }));
      },
    }),
  );
  await nextTick();
  const previous = [...observers];
  previous.forEach((notify) => notify());
  expect(subscribe).toHaveBeenCalledTimes(20);
  scope.renew(true);
  expect(release).toHaveBeenCalledTimes(20);
  subscribe.mockClear();
  previous.forEach((notify) => notify());
  count.value = 50;
  scope.renew(false);
  await nextTick();
  expect(subscribe).not.toHaveBeenCalled();
  expect(observers.size).toBe(50);
  observers.forEach((notify) => notify());
  expect(subscribe).toHaveBeenCalledTimes(50);
  table.unmount();
  expect(observers.size).toBe(0);
});

it("文件启停后先清理旧图，只重新订阅当前可见且仍有资格的引用", () => {
  vi.clearAllMocks();
  let visible!: (entries: { isIntersecting: boolean }[]) => void;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof visible) {
        visible = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const image = mount(
    defineComponent({
      setup() {
        const node = ref<Element>();
        useFileImage(node, ref({ refId: "same", version: "1" }));
        return () => h("span", { ref: node });
      },
    }),
  );
  refreshFileImages();
  expect(subscribe).not.toHaveBeenCalled();
  visible([{ isIntersecting: true }]);
  expect(subscribe).toHaveBeenCalledOnce();
  clear.mockClear();
  refreshFileImages();
  expect(clear).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledOnce();
  expect(subscribe).toHaveBeenCalledTimes(2);
  expect(clear.mock.invocationCallOrder[0]).toBeLessThan(subscribe.mock.invocationCallOrder[1]!);
  visible([{ isIntersecting: false }]);
  refreshFileImages();
  image.unmount();
  refreshFileImages();
  expect(subscribe).toHaveBeenCalledTimes(2);
});
