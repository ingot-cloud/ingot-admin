<template>
  <Teleport to="body">
    <Verify
      :style="{ zIndex: layer }"
      v-if="active"
      ref="verifyRef"
      mode="pop"
      captcha-type="blockPuzzle"
      :img-size="challengeImageSize"
      :captcha-get-url="captchaGetUrl"
      :captcha-check-url="captchaCheckUrl"
      :vc-scope="challenge?.scope"
      :scope-param="challenge?.scopeParam"
      :pass-token-param="challenge?.passTokenParam"
      @success="privateOnSuccess"
      @close="privateOnClose"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { ChallengeDismissed } from "@/files/preExecution";
import { useZIndex } from "element-plus";
import { useAuthStore, usePermissions } from "@/stores/modules/auth";
import { useWindowSize } from "@vueuse/core";
import Verify from "@/components/verifition/Verify.vue";
import {
  bindChallengeSolver,
  cancelGatewayChallenges,
  unbindChallengeSolver,
  buildCaptchaCheckPath,
  buildCaptchaGetPath,
  type ChallengeRequiredData,
} from "@ingot/shared";

interface VerifySuccessPayload {
  passToken?: string;
  scope?: string;
}

interface PendingChallenge {
  data: ChallengeRequiredData;
  dispose: () => void;
  resolve: (token: string) => void;
  reject: (error: Error) => void;
}

const { width: viewportWidth } = useWindowSize();
const challengeImageSize = computed(() => ({
  width: String(Math.min(330, Math.max(120, viewportWidth.value - 64))) + "px",
  height: "155px",
}));
const verifyRef = ref<InstanceType<typeof Verify>>();
const pending = shallowRef<PendingChallenge | null>(null);
const { nextZIndex } = useZIndex();
const layer = ref(0);
const permissions = usePermissions();
const auth = useAuthStore();
watch(
  () => [permissions.contextEpoch, auth.switchingIdentity, auth.loggingOut],
  cancelGatewayChallenges,
  { flush: "sync" },
);

const active = computed(() => Boolean(pending.value));
const challenge = computed(() => pending.value?.data);
const captchaGetUrl = computed(() =>
  challenge.value ? buildCaptchaGetPath(challenge.value.vcType) : "",
);
const captchaCheckUrl = computed(() =>
  challenge.value ? buildCaptchaCheckPath(challenge.value.checkPath) : "",
);

const privateSolve = (data: ChallengeRequiredData, signal: AbortSignal): Promise<string> => {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const close = () => privateSettle(new Error("安全验证已失效"));
    const current = {
      data,
      resolve,
      reject,
      dispose: () => signal.removeEventListener("abort", close),
    };
    signal.addEventListener("abort", close, { once: true });
    layer.value = nextZIndex();
    pending.value = current;
    nextTick(() => {
      if (pending.value === current) verifyRef.value?.show();
    });
  });
};

const privateSettle = (error?: Error, token?: string): void => {
  const current = pending.value;
  if (!current) return;
  current.dispose();
  pending.value = null;
  if (token) {
    current.resolve(token);
    return;
  }
  current.reject(error ?? new Error("已取消安全验证"));
};

const privateOnSuccess = (payload: VerifySuccessPayload): void => {
  if (!payload.passToken || payload.scope !== challenge.value?.scope) {
    privateSettle(new Error("未返回通行令牌"));
    return;
  }
  privateSettle(undefined, payload.passToken);
};

const privateOnClose = (): void => {
  privateSettle(new ChallengeDismissed("已取消安全验证"));
};

onMounted(() => {
  bindChallengeSolver(privateSolve);
});

onBeforeUnmount(() => {
  unbindChallengeSolver(privateSolve);
  privateSettle();
});
</script>
