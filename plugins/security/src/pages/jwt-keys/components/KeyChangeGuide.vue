<template>
  <in-button link type="primary" :icon="QuestionFilled" @click="visible = true">
    如何更换密钥
  </in-button>
  <in-dialog v-model="visible" title="如何更换密钥" width="min(520px, 94vw)" close-on-press-escape>
    <el-alert
      v-if="mode === JwtKeyMode.ReadOnly"
      type="info"
      :closable="false"
      show-icon
      title="如需换钥，请联系运维人员核对服务版本和签批配置。"
    />
    <dl class="guide">
      <dt>主动轮换</dt>
      <dd>适合计划内换钥。新令牌使用新密钥，原有令牌到期前仍可验签。</dd>
      <dt>紧急吊销</dt>
      <dd>
        怀疑密钥泄露时使用。吊销当前密钥会启用全新密钥，吊销历史密钥仅影响该版本。吊销不可撤销，相关用户可能需要重新登录。
      </dd>
      <template v-if="mode === JwtKeyMode.Direct">
        <dt>直接执行</dt>
        <dd>
          即使只有一把签名密钥，也可在「密钥版本」中选择操作。请核对密钥
          ID，填写原因并输入确认文字。提交后立即执行，结果可在「最近申请」查看。
        </dd>
      </template>
      <template v-else-if="mode === JwtKeyMode.Approval">
        <dt>独立签批流程</dt>
        <dd>
          有对应权限的管理员在「密钥版本」中选择操作，填写原因并提交。独立签发端核准后才会执行，可在「最近申请」查看工单进度。
        </dd>
      </template>
    </dl>
    <template #footer>
      <in-button type="primary" @click="visible = false">知道了</in-button>
    </template>
  </in-dialog>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { QuestionFilled } from "@element-plus/icons-vue";

import { JwtKeyMode } from "@/models/jwtKey";

defineProps<{ mode: JwtKeyMode }>();
const visible = ref(false);
</script>

<style scoped lang="postcss">
.guide {
  margin-bottom: 0;
  & dt {
    margin-top: var(--in-space-4);
    font-weight: var(--in-font-weight-section-title);
  }
  & dd {
    margin: var(--in-space-1) 0 0;
    color: var(--in-text-color-secondary);
    line-height: var(--in-line-height-body);
  }
}
</style>
