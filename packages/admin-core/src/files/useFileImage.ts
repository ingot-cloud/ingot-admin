import {
  inject,
  provide,
  onActivated,
  onDeactivated,
  onScopeDispose,
  ref,
  watch,
  type InjectionKey,
  type Ref,
} from "vue";
import type { FileRef, FileSize } from "@/api/common/files";
import { usePermissions, useAuthStore } from "@/stores/modules/auth";
import { thumbnails } from "./thumbnails";

let generation = 0;
const imageScope: InjectionKey<Ref<number>> = Symbol("file-image-scope");
const imageRevision = ref(0);

/** 文件可用性变化不会改变业务引用。先释放整批旧订阅，再由可见组件按当前身份重新取图。 */
export function refreshFileImages() {
  thumbnails.clear();
  imageRevision.value++;
}

/** 在列表或详情容器内调用。每次重新授权立即释放旧订阅，包含引用值未变化的刷新。 */
export function useFileImageScope() {
  const cycle = ref(++generation);
  provide(imageScope, cycle);
  return {
    renew: (loading = false) => {
      // 表格加载时可能仍保留上一页行。立即销毁旧图，禁止用旧行启动下一批。
      cycle.value = loading ? 0 : ++generation;
    },
  };
}

/** 组件只订阅视口内已获授权的引用。元素离开视口或身份变更时同步清空。 */
export function useFileImage(
  element: Ref<Element | undefined>,
  file: Ref<FileRef | undefined>,
  size: FileSize = "SMALL",
) {
  const src = ref<string>();
  const visible = ref(false);
  const active = ref(true);
  const cycle = inject(imageScope, undefined);
  const auth = useAuthStore();
  const permissions = usePermissions();
  let stop: (() => void) | undefined;
  function reset() {
    src.value = undefined;
    stop?.();
    stop = undefined;
  }
  function subscribe(retry = false) {
    reset();
    const current = file.value;
    if (
      current?.refId &&
      current.version &&
      cycle?.value !== 0 &&
      visible.value &&
      active.value &&
      !permissions.unavailable &&
      !auth.switchingIdentity &&
      !auth.loggingOut
    )
      stop = thumbnails.subscribe(
        current,
        size,
        (value) => {
          src.value = value;
        },
        retry ? ++generation : cycle?.value,
        permissions.version,
      );
  }
  watch(
    [element, () => cycle?.value],
    ([node, scope], _, onCleanup) => {
      // 复用行和新行在同一轮布局后判断可见性，不提前发送复用行。
      visible.value = false;
      if (!node || scope === 0 || typeof IntersectionObserver === "undefined") return;
      let current = true;
      const observer = new IntersectionObserver((entries) => {
        if (current) visible.value = entries.some((i) => i.isIntersecting);
      });
      observer.observe(node);
      onCleanup(() => {
        current = false;
        observer.disconnect();
      });
    },
    { immediate: true, flush: "sync" },
  );
  watch(
    [
      visible,
      active,
      imageRevision,
      () => file.value,
      () => file.value?.refId,
      () => file.value?.version,
      () => permissions.version,
      () => permissions.unavailable,
    ],
    () => subscribe(),
    { flush: "sync" },
  );
  watch(() => [permissions.contextEpoch, auth.switchingIdentity, auth.loggingOut], reset, {
    flush: "sync",
  });
  onDeactivated(() => {
    active.value = false;
  });
  onActivated(() => {
    active.value = true;
  });
  onScopeDispose(reset);
  return { src, reload: () => subscribe(true) };
}
