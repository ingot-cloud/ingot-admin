// @vitest-environment node
import { expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "@ingot/http-client";
import {
  ImagePurpose,
  ImageSaveConfirmed,
  ImageSaveForm,
  saveImageField,
  withoutLocalImage,
} from "@/api/common/businessImage";
import { filterParams } from "@/utils/object";
import { isFileRef, isIconName } from "./reference";

const state = vi.hoisted(() => ({
  status: vi.fn(),
  resume: vi.fn(),
  cancel: vi.fn(),
  confirm: vi.fn(),
  reconcile: vi.fn(),
  upload: vi.fn(),
  query: vi.fn(),
  refresh: vi.fn(),
  epoch: 1,
}));
vi.mock("@/query/client", () => ({
  getAdminQueryClient: () => ({ invalidateQueries: state.refresh }),
}));
vi.mock("@/utils/message", () => ({
  Confirm: { warning: state.confirm },
  Message: { warning: vi.fn(), error: vi.fn() },
}));
vi.mock("@/api/common/files", () => ({
  UploadStatusAPI: state.status,
  ImageUpload: class {
    uploadId = "original";
    start = state.upload;
    resume = state.resume;
    cancel = state.cancel;
    reconcile = state.reconcile;
  },
  UploadRejected: class extends Error {},
  FileFormSave: class {
    requestId = crypto.randomUUID();
    submitBody(save: (id: string) => Promise<unknown>) {
      return save(this.requestId);
    }
    reconcile(source: string) {
      return state.query(source, this.requestId).then((r: { data: unknown }) => r.data);
    }
  },
}));
vi.mock("./transport", () => ({
  sessionKey: () => String(state.epoch),
  guard: (key: string) => {
    if (key !== String(state.epoch)) throw new Error("身份已切换");
  },
}));
const image = { refId: "image", version: "1" };
const preview = "data:image/png;base64,YQ==";
beforeEach(() => {
  vi.clearAllMocks();
  state.status.mockReset().mockResolvedValue({ data: { uploadId: "original", state: "BOUND" } });
  state.epoch++;
});

it.each(["avatar", "icon"] as const)("表单过滤保留 %s 的缺省和显式清空语义", async (field) => {
  const purpose =
    field === "avatar" ? ImagePurpose.TENANT_SETTINGS_UPDATE : ImagePurpose.APPLICATION_UPDATE;
  for (const value of [undefined, null]) {
    const input = { name: "改名", description: "", [field]: value };
    filterParams(input, field);
    const body = await saveImageField(input, field, purpose, "1", async (data) => data);
    expect(body).toStrictEqual({
      name: "改名",
      description: null,
      ...(value === null ? { [field]: null } : {}),
    });
  }
});

it("保留、清空、Iconify 与嵌套创建均有独立操作号", async () => {
  const save = vi.fn(async (body: object, id: string) => ({ body, id }));
  const use = ImagePurpose.TENANT_SETTINGS_UPDATE;
  const same = await saveImageField(
    { avatar: image, name: "改名" },
    "avatar",
    use,
    undefined,
    save,
  );
  expect(same.body).toEqual({ name: "改名" });
  expect(same.id).toMatch(/^[0-9a-f-]{36}$/);
  const clear = await saveImageField({ avatar: null }, "avatar", use, undefined, save);
  expect(clear.body).toEqual({ avatar: null });
  expect(clear.id).not.toBe(same.id);
  expect(
    (await saveImageField({ icon: "ep:menu" }, "icon", ImagePurpose.APPLICATION_UPDATE, "42", save))
      .body,
  ).toEqual({ icon: "ep:menu" });
  expect(
    (
      await saveImageField(
        { avatar: null },
        "avatar",
        ImagePurpose.APP_USER_CREATE,
        undefined,
        save,
      )
    ).body,
  ).toEqual({});
  expect(state.upload).not.toHaveBeenCalled();
  expect(withoutLocalImage({ avatar: preview, name: "组织" }, "avatar")).toEqual({ name: "组织" });
  state.upload.mockResolvedValue({
    uploadId: "uid",
    state: "READY",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  });
  const result = await saveImageField(
    { icon: preview },
    "icon",
    ImagePurpose.APPLICATION_CREATE,
    undefined,
    async (application) => ({ application }),
  );
  expect(result).toEqual({ application: { iconUploadId: "uid" } });
  expect(state.upload.mock.calls[0][1]).toBe("application-icon-create");
});

it("拒绝路径、外部链接、双键及伪造的引用", async () => {
  const save = vi.fn();
  for (const avatar of [
    "",
    "https://example.test/image",
    "bucket/key",
    { ...image, url: "https://example.test/" },
    { refId: 3, version: "1" },
  ]) {
    expect(isFileRef(avatar)).toBe(false);
    expect(isIconName(avatar)).toBe(false);
    await expect(
      saveImageField({ avatar }, "avatar", ImagePurpose.APP_USER_UPDATE, "1", save),
    ).rejects.toThrow();
  }
  await expect(
    saveImageField(
      { avatar: null, avatarUploadId: "id" },
      "avatar",
      ImagePurpose.APP_USER_UPDATE,
      "1",
      save,
    ),
  ).rejects.toThrow();
  expect(save).not.toHaveBeenCalled();
  expect(state.upload).not.toHaveBeenCalled();
});

it("响应丢失后仅按原号查单，不重放创建或密码", async () => {
  const save = vi.fn<(body: object, id: string) => Promise<never>>(async () => {
    throw new Error("timeout");
  });
  const form = new ImageSaveForm();
  const submit = () =>
    saveImageField(
      { name: "first" },
      "avatar",
      ImagePurpose.TENANT_MEMBER_CREATE,
      undefined,
      save,
      form,
    );
  state.query
    .mockRejectedValueOnce(new Error("404"))
    .mockImplementationOnce(async (_source, requestId) => ({
      data: { requestId, state: "COMMITTED" },
    }));
  await expect(submit()).rejects.toThrow("结果待核对");
  await expect(submit()).rejects.toBeInstanceOf(ImageSaveConfirmed);
  expect(save).toHaveBeenCalledTimes(1);
  expect(state.query.mock.calls).toEqual([
    ["iam", save.mock.calls[0][1]],
    ["iam", save.mock.calls[0][1]],
  ]);
  expect(state.refresh).toHaveBeenCalledOnce();
});

it.each(["FileStateConflict", "IdempotencyConflict", "S0500"])(
  "业务包装的 %s 仍按原操作号查单",
  async (code) => {
    const save = vi.fn().mockRejectedValue(new ApiError({ kind: "business", code, message: code }));
    state.query.mockImplementationOnce(async (_source, requestId) => ({
      data: { requestId, state: "COMMITTED" },
    }));
    await expect(
      saveImageField(
        { name: "first" },
        "avatar",
        ImagePurpose.TENANT_MEMBER_CREATE,
        undefined,
        save,
      ),
    ).rejects.toThrow("已保存");
    expect(save).toHaveBeenCalledTimes(1);
    expect(state.query).toHaveBeenCalledWith("iam", save.mock.calls[0][1]);
  },
);

it("同类新增表单分别查单，草稿改变不会把旧申请重新提交", async () => {
  const a = new ImageSaveForm(),
    b = new ImageSaveForm();
  const save = vi.fn().mockRejectedValueOnce(new Error("网络中断")).mockResolvedValueOnce("B");
  const submit = (name: string, form: ImageSaveForm) =>
    saveImageField({ name }, "avatar", ImagePurpose.TENANT_MEMBER_CREATE, undefined, save, form);
  state.query
    .mockRejectedValueOnce(new Error("404"))
    .mockImplementationOnce(async (_source, requestId) => ({
      data: { requestId, state: "COMMITTED" },
    }));
  await expect(submit("A", a)).rejects.toThrow("待核对");
  expect(await submit("B", b)).toBe("B");
  await expect(submit("C", a)).rejects.toBeInstanceOf(ImageSaveConfirmed);
  expect(save.mock.calls.map(([body]) => body.name)).toEqual(["A", "B"]);
  expect(save.mock.calls[0][1]).not.toBe(save.mock.calls[1][1]);
  expect(state.query.mock.calls[1][1]).toBe(save.mock.calls[0][1]);
});

it.each(Object.values(ImagePurpose))("取消 %s 首次建单可重新保存，不查询空单", async (purpose) => {
  const form = new ImageSaveForm();
  const save = vi.fn().mockResolvedValue("done");
  state.upload
    .mockImplementationOnce(async function (this: { uploadId?: string }) {
      this.uploadId = undefined;
      throw new ApiError({ kind: "cancelled", code: "UploadCreationDeclined", message: "取消" });
    })
    .mockResolvedValueOnce({
      state: "READY",
      uploadId: "original",
      expiresAt: "2099-01-01T00:00:00Z",
    });
  const submit = () =>
    saveImageField({ avatar: preview }, "avatar", purpose, undefined, save, form);
  await expect(submit()).rejects.toThrow("未创建上传单");
  expect(save).not.toHaveBeenCalled();
  expect(await submit()).toBe("done");
  expect(state.upload).toHaveBeenCalledTimes(2);
  expect(state.resume).not.toHaveBeenCalled();
  expect(state.query).not.toHaveBeenCalled();
});

it("上传响应丢失后显式保存仅续办同一笔上传", async () => {
  const form = new ImageSaveForm();
  const save = vi.fn().mockResolvedValue("done");
  state.upload.mockRejectedValueOnce(new Error("断流"));
  state.resume.mockResolvedValueOnce({
    state: "READY",
    uploadId: "original",
    expiresAt: new Date(Date.now() + 30000).toISOString(),
  });
  const submit = () =>
    saveImageField(
      { avatar: preview },
      "avatar",
      ImagePurpose.APP_USER_CREATE,
      undefined,
      save,
      form,
    );
  await expect(submit()).rejects.toThrow("待核对");
  expect(await submit()).toBe("done");
  expect(state.upload).toHaveBeenCalledTimes(1);
  expect(state.resume).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0]).toEqual({ avatarUploadId: "original" });
});

it("图片未决时改变草稿先取消原单，新草稿不继承凭证", async () => {
  const form = new ImageSaveForm(),
    save = vi.fn();
  state.upload.mockRejectedValueOnce(new Error("断流"));
  const submit = (name: string) =>
    saveImageField(
      { name, avatar: preview },
      "avatar",
      ImagePurpose.APP_USER_CREATE,
      undefined,
      save,
      form,
    );
  await expect(submit("A")).rejects.toThrow("待核对");
  state.confirm.mockRejectedValueOnce(new Error("取消")).mockResolvedValueOnce(true);
  await expect(submit("B")).rejects.toThrow("保留原上传");
  expect(state.cancel).not.toHaveBeenCalled();
  state.reconcile.mockResolvedValueOnce({ state: "RECEIVED" });
  await expect(submit("B")).rejects.toThrow("草稿已变化");
  expect(state.cancel).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
});

it("表单关闭后迟到的 READY 不再触发保存", async () => {
  const form = new ImageSaveForm(),
    save = vi.fn();
  let finish!: (v: unknown) => void;
  state.upload.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = saveImageField(
    { avatar: preview },
    "avatar",
    ImagePurpose.APP_USER_CREATE,
    undefined,
    save,
    form,
  );
  form.reset();
  finish({
    state: "READY",
    uploadId: "old",
    expiresAt: new Date(Date.now() + 30000).toISOString(),
  });
  await expect(pending).rejects.toThrow("已关闭");
  expect(save).not.toHaveBeenCalled();
});

it("只有业务成功后才等绑定，READY 最多补查一次，依赖失败不重放业务", async () => {
  const form = new ImageSaveForm();
  state.upload.mockResolvedValueOnce({
    uploadId: "original",
    state: "READY",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  });
  const save = vi.fn(async () => {
    expect(state.status).not.toHaveBeenCalled();
    return "committed";
  });
  state.status
    .mockResolvedValueOnce({ data: { uploadId: "original", state: "READY" } })
    .mockRejectedValueOnce(new Error("断流"));
  expect(
    await saveImageField(
      { avatar: preview },
      "avatar",
      ImagePurpose.APP_USER_CREATE,
      undefined,
      save,
      form,
    ),
  ).toBe("committed");
  expect(state.status).toHaveBeenCalledTimes(2);
  expect(state.query).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  "首查耗时或不响应时绑定等待仍然共用 1.8 秒预算，首查未返回 %s",
  async (stalled) => {
    vi.useFakeTimers();
    try {
      state.upload.mockResolvedValueOnce({
        uploadId: "original",
        state: "READY",
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      });
      state.status.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            if (!stalled)
              setTimeout(() => resolve({ data: { uploadId: "original", state: "READY" } }), 1500);
          }),
      );
      const saved = vi.fn();
      const result = saveImageField(
        { avatar: preview },
        "avatar",
        ImagePurpose.APP_USER_CREATE,
        undefined,
        async () => "committed",
        new ImageSaveForm(),
      ).then(saved);
      await vi.advanceTimersByTimeAsync(1799);
      expect(saved).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(saved).toHaveBeenCalledWith("committed");
      expect(state.status).toHaveBeenCalledTimes(1);
      expect(state.status.mock.calls[0][1].aborted).toBe(true);
      await result;
    } finally {
      vi.useRealTimers();
    }
  },
);
