import { ref, watch, type ComputedRef } from "vue";
import { useDocumentVisibility } from "@vueuse/core";
import { isApiError } from "@ingot/admin-core";
import { PreviewPolicyAPI } from "@/api/settings/files";
import type { Impact, PolicyDraft } from "@/models/files";

const previewDelay = 500;

export function usePolicyPreview(id: string, draft: ComputedRef<PolicyDraft | undefined>) {
  const visibility = useDocumentVisibility();
  const impact = ref<Impact>();
  const failure = ref("");
  const attempt = ref(0);
  function retryPreview() {
    attempt.value++;
  }

  // 同步撤销旧结果，仅对最新草稿延迟发起请求。切换窗口、关闭和撤权都清理在途检查。
  watch(
    [draft, visibility, attempt],
    ([delta, state], _, onCleanup) => {
      impact.value = undefined;
      failure.value = "";
      if (!delta || state !== "visible") return;

      const controller = new AbortController();
      const { signal } = controller;
      let timer = setTimeout(async () => {
        try {
          const { data } = await PreviewPolicyAPI(id, delta, signal);
          if (signal.aborted) return;
          const remaining = Date.parse(data.expiresAt) - Date.now();
          if (!(remaining > 0) || !data.previewId || !Array.isArray(data.conflicts)) {
            failure.value = "检查结果无效或已过期，请重试。";
            return;
          }
          impact.value = data;
          timer = setTimeout(retryPreview, remaining);
        } catch (error) {
          if (signal.aborted) return;
          const status = isApiError(error) ? error.status : undefined;
          if (status === 403) failure.value = "无法检查影响，请核对当前权限。";
          else if (status === 409) failure.value = "策略版本已变化，请重新打开策略。";
          else failure.value = "无法检查影响，请核对策略设置后重试。";
        }
      }, previewDelay);
      onCleanup(() => {
        clearTimeout(timer);
        controller.abort();
      });
    },
    { immediate: true, flush: "sync" },
  );
  return { impact, failure, retryPreview };
}
