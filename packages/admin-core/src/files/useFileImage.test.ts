import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import { useFileImage, useFileImageScope } from "./useFileImage";

const { subscribe, release } = vi.hoisted(() => {
  const release = vi.fn();
  return { subscribe: vi.fn(() => release), release };
});
vi.mock("./thumbnails", () => ({ thumbnails: { subscribe } }));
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
