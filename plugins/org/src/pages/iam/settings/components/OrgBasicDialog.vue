<template>
  <in-dialog v-model="visible" title="编辑基础信息" width="560px" append-to-body>
    <el-form label-position="top">
      <el-form-item label="组织 Logo">
        <in-common-upload-avatar v-model="avatar" />
        <in-button v-if="avatar" link @in-click="avatar = null">清除</in-button>
      </el-form-item>
      <el-form-item label="组织名称" required>
        <el-input v-model="name" maxlength="128" placeholder="请输入组织名称" />
      </el-form-item>
    </el-form>
    <template #footer>
      <in-button @click="visible = false">取消</in-button>
      <in-button type="primary" :loading="saving" @click="privateOnSave">保存</in-button>
    </template>
  </in-dialog>
</template>

<script setup lang="ts">
import { useImageSaveForm, ImageSaveConfirmed, type ImageSaveForm } from "@ingot/admin-core";
import { Message, type R } from "@ingot/admin-core";
import type { ResourceDetail, TenantRecord, TenantSettingsInput } from "@ingot/admin-common";

defineOptions({ name: "OrgBasicDialog" });

const props = defineProps<{
  save: (
    input: TenantSettingsInput,
    options?: undefined,
    form?: ImageSaveForm,
  ) => Promise<R<ResourceDetail<TenantRecord>>>;
}>();

const emit = defineEmits<{
  saved: [ResourceDetail<TenantRecord>];
  confirmed: [];
}>();

const visible = ref(false);
const imageForm = useImageSaveForm(visible);
const saving = ref(false);
const version = ref("");
const name = ref("");
const avatar = ref<import("@ingot/admin-core").BusinessImage>();

const show = (record: TenantRecord, expectedVersion: string): void => {
  version.value = expectedVersion;
  name.value = record.name;
  avatar.value = record.avatar ?? undefined;
  visible.value = true;
};

const privateOnSave = (): void => {
  const nextName = name.value.trim();
  if (!nextName || saving.value) {
    if (!nextName) {
      Message.warning("请输入组织名称");
    }
    return;
  }
  saving.value = true;
  props
    .save(
      {
        expectedVersion: version.value,
        name: nextName,
        avatar: avatar.value,
      },
      undefined,
      imageForm,
    )
    .then((response) => {
      visible.value = false;
      Message.success("保存成功");
      emit("saved", response.data);
    })
    .catch((error: unknown) => {
      if (error instanceof ImageSaveConfirmed) {
        visible.value = false;
        emit("confirmed");
        return;
      }
    })
    .finally(() => {
      saving.value = false;
    });
};

defineExpose({ show });
</script>
