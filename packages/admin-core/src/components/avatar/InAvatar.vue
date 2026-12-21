<template>
  <span v-if="hasContent" class="in-avatar-field">
    <span v-if="showAvatar" class="in-avatar" :style="avatarStyle" aria-hidden="true">
      <InImage
        v-if="hasImage"
        class="in-avatar__image"
        :src="src || avatar"
        :draft="draft"
        :alt="name || ''"
      >
        <span class="in-avatar__fallback">{{ initials }}</span>
      </InImage>
      <span v-else class="in-avatar__fallback">{{ initials }}</span>
    </span>
    <span v-if="hasName" class="in-avatar-field__name">
      <slot>{{ name }}</slot>
    </span>
  </span>
</template>
<script lang="ts" setup>
import { computed } from "vue";
import InImage from "./InImage.vue";
import { isFileRef, localPreview, type BusinessImage } from "@/files/reference";
import type { InAvatarSize } from "../types";
import { avatarInitials } from "./avatarInitials";

defineOptions({
  name: "InAvatar",
});

const props = withDefaults(
  defineProps<{
    name?: string;
    src?: BusinessImage;
    avatar?: BusinessImage;
    draft?: boolean;
    showAvatar?: boolean;
    showName?: boolean;
    size?: InAvatarSize;
    color?: string;
  }>(),
  {
    showAvatar: true,
    showName: true,
  },
);

const slots = defineSlots<{
  default?: () => unknown;
}>();

const hasImage = computed(
  () =>
    isFileRef(props.src || props.avatar) ||
    (props.draft && localPreview(props.src || props.avatar)),
);
const initials = computed(() => avatarInitials(props.name));
const hasName = computed(
  () => props.showName && (Boolean(props.name?.trim()) || Boolean(slots.default)),
);
const hasContent = computed(() => props.showAvatar || hasName.value);
const avatarStyle = computed(() => {
  const style: Record<string, string> = {};
  if (props.color) {
    style["--in-avatar-color"] = props.color;
  }
  if (typeof props.size === "number") {
    style["--in-avatar-size"] = `${props.size}px`;
  } else if (props.size === "lg") {
    style["--in-avatar-size"] = "var(--in-avatar-size-lg)";
  }
  return Object.keys(style).length > 0 ? style : undefined;
});
</script>
<style lang="postcss" scoped>
.in-avatar-field {
  @apply inline-flex items-center min-w-0;
  gap: var(--in-space-2);
  vertical-align: middle;
}

.in-avatar {
  box-sizing: border-box;
  display: inline-block;
  flex-shrink: 0;
  width: var(--in-avatar-size);
  height: var(--in-avatar-size);
  margin: 0;
  padding: 0;
  overflow: hidden;
  position: relative;
  list-style: none;
  font-size: var(--in-font-size-body);
  font-variant: tabular-nums;
  font-weight: var(--in-font-weight-section-title);
  line-height: 1;
  vertical-align: middle;
  border-radius: 50%;
  background: var(--in-avatar-color, var(--in-color-primary));
  color: var(--in-text-color-inverse);
}

.in-avatar__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.in-avatar__fallback {
  @apply inline-flex items-center justify-center w-full h-full;
  overflow: hidden;
  font-size: calc(var(--in-avatar-size) * 0.5);
  line-height: 1;
  white-space: nowrap;
  user-select: none;
}

.in-avatar-field__name {
  @apply min-w-0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--in-text-color);
  font-size: var(--in-font-size-body);
  line-height: var(--in-line-height-body);
}
</style>
