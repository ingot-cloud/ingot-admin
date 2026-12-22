import { onScopeDispose, watch, type Ref } from "vue";
import { ImageSaveForm } from "@/api/common/businessImage";

/** 每个抽屉和弹窗独立持有自己的上传与业务操作，关闭时隔离迟到结果。 */
export function useImageSaveForm(visible: Ref<boolean>) {
  const form = new ImageSaveForm();
  watch(visible, () => form.reset(), { flush: "sync" });
  onScopeDispose(() => form.reset());
  return form;
}
