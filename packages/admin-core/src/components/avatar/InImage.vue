<template>
  <span ref="container" class="in-image">
    <img v-if="source && !failed" :src="source" :alt="alt" @error="failed = true" />
    <slot v-else />
  </span>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { getActivePinia } from "pinia";
import { useFileImage } from "@/files/useFileImage";
import { isFileRef, localPreview, type BusinessImage } from "@/files/reference";
import type { FileSize } from "@/api/common/files";

defineOptions({ name: "InImage" });
const props = withDefaults(
  defineProps<{ src?: BusinessImage; alt?: string; size?: FileSize; draft?: boolean }>(),
  { alt: "", size: "SMALL" },
);
const container = ref<HTMLElement>();
const reference = computed(() => (isFileRef(props.src) ? props.src : undefined));
const { src } = getActivePinia()
  ? useFileImage(container, reference, props.size)
  : { src: ref<string>() };
const source = computed(() => src.value || (props.draft ? localPreview(props.src) : undefined));
const failed = ref(false);
watch(source, () => {
  failed.value = false;
});
</script>
<style scoped>
.in-image {
  display: inline-flex;
  overflow: hidden;
  align-items: center;
  justify-content: center;
}
.in-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
