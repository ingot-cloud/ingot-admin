<template>
  <div class="w-full min-w-0">
    <el-input
      :model-value="amount"
      inputmode="decimal"
      placeholder="填写大小上限"
      aria-label="文件大小上限"
      :aria-invalid="!!error"
      @update:model-value="update"
    >
      <template #append>
        <in-select
          :model-value="unit"
          class="min-w-88px!"
          aria-label="大小单位"
          placeholder="单位"
          :options="units"
          @update:model-value="changeUnit"
        />
      </template>
    </el-input>
    <div
      v-if="editable && presets.length"
      class="mt-2 flex flex-wrap gap-2"
      role="group"
      aria-label="常用文件大小"
    >
      <in-button
        v-for="size in presets"
        :key="size"
        class="m-0!"
        size="small"
        :type="model === size ? 'primary' : 'default'"
        :plain="model === size"
        :aria-pressed="model === size"
        @click="choose(size)"
        >{{ bytes(size) }}</in-button
      >
    </div>
    <el-text v-if="error" type="danger" size="small" role="alert">{{ error }}</el-text>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { bytes } from "../files/table";

const model = defineModel<number>();
const { limit, editable } = defineProps<{ limit: number; editable: boolean }>();
const KiB = 1024;
const MiB = KiB ** 2;
const GiB = KiB ** 3;
const units = computed(() =>
  [
    { label: "GiB", value: GiB },
    { label: "MiB", value: MiB },
    { label: "KiB", value: KiB },
    { label: "B", value: 1 },
  ].filter(({ value }) => value <= limit),
);
const presets = computed(() =>
  [512 * KiB, MiB, 2 * MiB, 5 * MiB, 10 * MiB, 64 * MiB, 256 * MiB, GiB]
    .filter((size) => size <= limit)
    .slice(-4),
);

const amount = ref("");
const unit = ref(1);
const count = computed(() => Number(amount.value) * unit.value);
const error = computed(() => {
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(amount.value) || count.value <= 0)
    return "请输入大于 0 的文件大小";
  if (count.value > limit) return "文件大小不能超过 " + bytes(limit);
  if (!Number.isSafeInteger(count.value)) return "换算后须为整数字节，请调整数值或单位";
  return "";
});

function display(size: number) {
  unit.value =
    units.value.find(({ value }) => size >= value && (size * 100) % value === 0)?.value ?? 1;
  amount.value = String(size / unit.value);
}
watch(
  model,
  (size) => {
    if (size !== undefined && size !== count.value) display(size);
  },
  { immediate: true },
);

function update(text: string) {
  amount.value = text;
  model.value = error.value ? undefined : count.value;
}
function changeUnit(next: number) {
  unit.value = next;
  // 1 GiB = 2^30 字节，最多 30 位小数可精确表示任意整数字节。
  if (model.value !== undefined)
    amount.value = (model.value / next).toFixed(30).replace(/\.?0+$/, "");
  else update(amount.value);
}
function choose(size: number) {
  display(size);
  model.value = size;
}
</script>
