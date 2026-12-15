<template>
  <in-drawer :title="title" v-model="visible">
    <in-form ref="editFormRef" :model="editForm" :rules="rules">
      <el-form-item label="AppID" prop="appId">
        <el-input v-model="editForm.appId" clearable placeholder="请输入AppID"></el-input>
      </el-form-item>
      <el-form-item label="AppSecret" prop="appSecret">
        <el-input
          v-model="editForm.appSecret"
          type="password"
          autocomplete="new-password"
          clearable
          :placeholder="edit ? '请输入新密钥，留空保留原值' : '请输入 AppSecret'"
        />
      </el-form-item>
      <el-form-item label="社交类型" prop="type">
        <in-select
          w-full
          v-model="editForm.type"
          :options="socialTypeEnumsEnum.getOptions()"
          placeholder="请选择社交类型"
        />
      </el-form-item>
      <el-form-item label="社交名称" prop="name">
        <el-input v-model="editForm.name" clearable placeholder="请输入社交名称"></el-input>
      </el-form-item>
      <el-form-item label="重定向URL">
        <el-input
          v-model="editForm.redirectUrl"
          placeholder="请输入重定向 URL（可空）"
          clearable
        ></el-input>
      </el-form-item>
    </in-form>
    <template #footer>
      <in-button :loading="loading" type="primary" @click="handleConfirmClick"> 确定 </in-button>
    </template>
  </in-drawer>
</template>
<script lang="ts">
import type { SysSocialDetails as P } from "@/models";
export interface API {
  show(data?: P): void;
}
</script>
<script lang="ts" setup>
import type { SocialConfigWrite, SysSocialDetails } from "@/models";
import { useSocialTypeEnumsEnum } from "@/models/enums";
import { Message } from "@ingot/admin-core";
import { copyParams, getDiff } from "@ingot/admin-core";
import { CreateSocialAPI, UpdateSocialAPI } from "@/api/platform/dev/social";
import { silentQueryRequest } from "@ingot/admin-core";

const edit = ref(false);
const rules = computed(() => ({
  appId: [{ required: true, message: "请输入AppID", trigger: "blur" }],
  appSecret: [
    { required: !edit.value, whitespace: true, message: "请输入 AppSecret", trigger: "blur" },
  ],
  type: [{ required: true, message: "请选择社交类型", trigger: "blur" }],
  name: [{ required: true, message: "请输入社交名称", trigger: "blur" }],
}));

const defaultEditForm: SocialConfigWrite = {
  id: undefined,
  appId: undefined,
  appSecret: undefined,
  redirectUrl: undefined,
  name: undefined,
  type: undefined,
  status: undefined,
};

const emits = defineEmits(["success"]);

const socialTypeEnumsEnum = useSocialTypeEnumsEnum();
const editFormRef = ref();
const editForm = reactive(Object.assign({}, defaultEditForm));
const rawForm = reactive(Object.assign({}, defaultEditForm));
const loading = ref(false);
const title = ref("");
const visible = ref(false);

watch(visible, (open) => {
  if (!open) editForm.appSecret = undefined;
});

const show = (data?: SysSocialDetails) => {
  visible.value = true;

  // 重置数据
  copyParams(editForm, defaultEditForm);
  copyParams(rawForm, defaultEditForm);
  nextTick(() => {
    const form = unref(editFormRef);
    form.clearValidate();
  });

  if (data) {
    title.value = "编辑";
    edit.value = true;
    const { id, appId, name, type, redirectUrl, status } = data;
    const current = { id, appId, name, type, redirectUrl, status };
    copyParams(editForm, current);
    copyParams(rawForm, current);
  } else {
    title.value = "创建";
    edit.value = false;
  }
};
const handleConfirmClick = () => {
  const form = unref(editFormRef);
  form.validate((valid: boolean) => {
    if (valid) {
      loading.value = true;
      let request;
      if (edit.value) {
        const params = getDiff<SocialConfigWrite>(rawForm, editForm);
        if (!params.appSecret?.trim()) delete params.appSecret;
        if (Object.keys(params).length === 0) {
          loading.value = false;
          Message.warning("未改变数据");
          return;
        }
        params.id = rawForm.id;
        request = UpdateSocialAPI(params, silentQueryRequest());
      } else {
        request = CreateSocialAPI(Object.assign({}, toRaw(editForm)), silentQueryRequest());
      }

      request
        .then(() => {
          loading.value = false;
          Message.success("操作成功");
          visible.value = false;
          emits("success");
        })
        .catch(() => {
          loading.value = false;
        });
    }
  });
};

defineExpose({
  show,
});
</script>
