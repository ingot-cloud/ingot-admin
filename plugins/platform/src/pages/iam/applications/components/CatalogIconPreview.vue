<template>
  <InImage
    v-if="value"
    :src="value"
    draft
    class="w-[var(--in-menu-icon-size)] h-[var(--in-menu-icon-size)] rounded-4px shrink-0"
  >
    <in-icon v-if="isIconName(value)" :name="value" />
  </InImage>
</template>
<script setup lang="ts">
import { InImage, isIconName, type BusinessImage } from "@ingot/admin-core";
defineProps<{ value?: BusinessImage }>();
</script>
