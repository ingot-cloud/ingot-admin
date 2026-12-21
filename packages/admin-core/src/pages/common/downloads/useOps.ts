import { DownloadFileAPI } from "@/api/common/files";
import { canDownload, type DownloadTask } from "@/models/download";
import { Message } from "@/utils/message";
import { BLOB_LIMIT, type FileTarget } from "@/files/transport";
import { useServerPaging } from "@/query";
import { DownloadPageQueryOptions } from "./downloadQuery";

type FilePicker = (options: {
  suggestedName: string;
}) => Promise<{ createWritable(): Promise<FileTarget> }>;
export const useOps = () => {
  const paging = useServerPaging<DownloadTask, Record<string, never>>({
    queryOptions: DownloadPageQueryOptions,
  });
  const linkingId = ref<string>();

  let controller: AbortController | undefined;
  onScopeDispose(() => controller?.abort());
  onDeactivated(() => controller?.abort());
  const download = async (task: DownloadTask): Promise<void> => {
    if (linkingId.value || !canDownload(task) || !task.fileRef) return;
    controller = new AbortController();
    linkingId.value = task.id;
    try {
      const name = task.filename || "导出文件";
      let target: FileTarget | undefined;
      if (Number(task.fileSize) > BLOB_LIMIT) {
        const picker = (window as Window & { showSaveFilePicker?: FilePicker }).showSaveFilePicker;
        if (!picker) throw new Error("当前浏览器不支持大文件流式下载");
        const handle = await picker.call(window, { suggestedName: name });
        if (controller.signal.aborted) return;
        target = await handle.createWritable();
      }
      const { data } = await DownloadFileAPI(task.fileRef, { signal: controller.signal, target });
      if (target || controller.signal.aborted) return;
      const anchor = document.createElement("a");
      const url = URL.createObjectURL(data);
      anchor.href = url;
      anchor.download = name;
      try {
        anchor.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      )
        return;
      Message.error("下载未完成，请检查权限、网络和浏览器支持后重试");
      void paging.query.refetch();
    } finally {
      linkingId.value = undefined;
    }
  };

  return {
    loading: paging.loading,
    pageInfo: paging.pageInfo,
    fetchData: paging.fetchData,
    linkingId,
    download,
  };
};
