<template>
  <in-selection-field
    :items="items"
    closable
    placeholder="请选择操作者"
    @click="picker?.show(items)"
    @remove="select([])"
  />
  <BizIamMemberPickerDialog
    ref="picker"
    :multiple="false"
    title="选择操作者"
    search-placeholder="请输入姓名"
    :load-members="loadMembers"
    @confirm="select"
  />
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import type { IamSelectOption } from "../../models/iam";
import BizIamMemberPickerDialog from "../BizIamMemberPickerDialog.vue";
import type { AuditOptions } from "./useOps";

const props = defineProps<{ memberId?: string; loadMembers: AuditOptions["loadActorMembers"] }>();
const emit = defineEmits<{ change: [id?: string] }>();
const picker = ref<{ show: (current: IamSelectOption[]) => void }>();
const selected = ref<IamSelectOption>();
const items = computed(() => {
  if (!props.memberId) return [];
  return [
    selected.value?.id === props.memberId
      ? selected.value
      : { id: props.memberId, name: "已选成员" },
  ];
});
function select(members: IamSelectOption[]) {
  selected.value = members[0];
  emit("change", selected.value?.id);
}
</script>
