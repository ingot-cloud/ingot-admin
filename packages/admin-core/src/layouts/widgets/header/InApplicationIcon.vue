<template>
  <InImage v-if="isFileRef(icon)" :src="icon" class="in-application-icon">
    <in-icon :name="failed || !isIconName(icon) ? 'ep:monitor' : icon" />
  </InImage>
  <in-icon
    v-else
    class="in-application-icon"
    :name="failed || !isIconName(icon) ? 'ep:monitor' : icon"
  />
</template>
<script setup lang="ts">
import { ref, watch } from "vue";
import InImage from "@/components/avatar/InImage.vue";
import { isFileRef, isIconName, type BusinessImage } from "@/files/reference";
import { getIcon, loadIcon } from "virtual:ingot-iconify-icon";
import { getAdminRuntimeConfig } from "@/runtime";
const props = defineProps<{ icon?: BusinessImage }>();
const failed = ref(false);
let generation = 0;
watch(
  () => props.icon,
  async (icon) => {
    const current = ++generation;
    failed.value = false;
    if (
      !isIconName(icon) ||
      icon.startsWith(`${getAdminRuntimeConfig().branding.symbol}:`) ||
      getIcon(icon)
    )
      return;
    try {
      await loadIcon(icon);
      if (current === generation) failed.value = !getIcon(icon);
    } catch {
      if (current === generation) failed.value = true;
    }
  },
  { immediate: true },
);
</script>
<style scoped>
.in-application-icon {
  width: 1em;
  height: 1em;
  object-fit: contain;
  flex-shrink: 0;
}
</style>
