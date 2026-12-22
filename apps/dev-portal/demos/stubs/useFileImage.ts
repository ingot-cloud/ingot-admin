import { ref } from "vue";

/** 静态演示没有授权文件，保留 InImage 自身的回退内容。 */
export function useFileImage() {
  return { src: ref<string>() };
}
