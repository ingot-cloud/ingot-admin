<template>
  <el-upload
    :accept="accept"
    :disabled="disabled"
    :show-file-list="false"
    :on-error="handleUploadError"
    :on-success="handleUploadSuccess"
    :http-request="uploadRequest"
  >
    <InImage v-if="model" :src="model" draft class="w-40px h-40px" />
    <div v-else class="empty-avatar">
      <el-icon><Plus /></el-icon>
    </div>
  </el-upload>
</template>
<script lang="ts" setup>
import InImage from "../avatar/InImage.vue";
import type { UploadRequestOptions } from "element-plus";
import { Message } from "@/utils/message";
import { BUSINESS_IMAGE_ACCEPT, localImagePreview } from "@/api/common/businessImage";
import { Plus } from "@element-plus/icons-vue";

const model = defineModel<import("@/files/reference").BusinessImage>();
defineProps({
  disabled: {
    type: Boolean,
    default: false,
  },
  accept: {
    type: String,
    default: BUSINESS_IMAGE_ACCEPT,
  },
});

const uploadRequest = (options: UploadRequestOptions) => localImagePreview(options.file);
const handleUploadSuccess = (preview: string) => {
  model.value = preview;
};
const handleUploadError = (error: Error) => {
  Message.error(error.message);
};
</script>
<style scoped lang="postcss">
.empty-avatar {
  @apply flex items-center justify-center;
  height: 40px;
  width: 40px;
  border-radius: 4px;
  border: 1px solid var(--in-border-color);
}
</style>
