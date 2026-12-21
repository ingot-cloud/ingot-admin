<template>
  <el-upload
    :action="action"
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
import type { PropType } from "vue";
import type { UploadRequestOptions } from "element-plus";
import type { UploadAPIFn } from "./types";
import { Message } from "@/utils/message";
import { BUSINESS_IMAGE_ACCEPT, localImagePreview } from "@/api/common/oss";
import { Plus } from "@element-plus/icons-vue";

const model = defineModel<import("@/files/reference").BusinessImage>();
const props = defineProps({
  disabled: {
    type: Boolean,
    default: false,
  },
  accept: {
    type: String,
    default: BUSINESS_IMAGE_ACCEPT,
  },
  api: {
    type: Function as PropType<UploadAPIFn>,
    required: false,
  },
  action: {
    type: String,
    default: "",
  },
});

const uploadRequest = async (options: UploadRequestOptions): Promise<unknown> => {
  if (!props.api) return { data: { url: await localImagePreview(options.file) } };
  return props.api({
    file: options.file,
    fileName: options.file.name,
  });
};
const handleUploadSuccess = (res: { data: { url: string } }) => {
  model.value = res.data.url;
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
