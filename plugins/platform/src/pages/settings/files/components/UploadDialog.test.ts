import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@ingot/admin-core";
import UploadDialog from "./UploadDialog.vue";

const start = vi.hoisted(() => vi.fn());
vi.mock("@ingot/admin-core", async (original) => ({
  ...(await original<typeof import("@ingot/admin-core")>()),
  useCapabilities: () => ({ hasAction: () => true }),
  ImageUpload: class {
    uploadId?: string;
    start = start;
  },
}));
vi.mock("../useOps", () => ({
  permission: vi.fn(),
  useFileQuery: () => ({ data: ref(), error: ref("") }),
}));
vi.mock("@/api/settings/files", () => ({ PoliciesAPI: vi.fn() }));

async function failedUpload(error: ApiError, uploadId?: string) {
  start.mockImplementationOnce(async function (this: { uploadId?: string }) {
    this.uploadId = uploadId;
    throw error;
  });
  const wrapper = mount(UploadDialog, {
    props: { multipartEnabled: false },
    global: {
      stubs: {
        ElDialog: { template: "<div><slot/><slot name='footer'/></div>" },
        ElForm: { template: "<form><slot/></form>" },
        ElFormItem: { template: "<div><slot/></div>" },
        ElAlert: { props: ["title"], template: "<div>{{ title }}</div>" },
        ElText: true,
        ElProgress: true,
        InSelect: { props: ["options"], template: "<select/>" },
        InButton: { props: ["icon"], template: "<button><slot/></button>" },
      },
    },
  });
  const input = wrapper.get("input");
  Object.defineProperty(input.element, "files", { value: [new File(["a"], "a.png")] });
  await input.trigger("change");
  const submit = wrapper.findAll("button").find((button) => button.text() === "上传");
  if (!submit) throw new Error("上传按钮不可见");
  await submit.trigger("click");
  await flushPromises();
  return wrapper;
}

describe("上传单创建结果", () => {
  const declined = new ApiError({
    kind: "cancelled",
    code: "UploadCreationDeclined",
    message: "已取消原操作",
  });

  it("执行前明确取消建单，恢复选择且不提示核对", async () => {
    const wrapper = await failedUpload(declined);
    expect(wrapper.text()).toContain("已取消上传，未创建上传单");
    expect(wrapper.text()).not.toContain("核对");
    expect(wrapper.get("input").element.disabled).toBe(false);
    expect(wrapper.get("button").text()).toBe("重新选择");
    expect(wrapper.get("button").element.disabled).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toContain("a.png");
    expect(wrapper.get("select").element.disabled).toBe(false);
    wrapper.unmount();
  });

  it.each([
    [new ApiError({ kind: "network", message: "断网" }), undefined],
    [new ApiError({ kind: "timeout", message: "超时" }), undefined],
    [new ApiError({ kind: "cancelled", message: "已取消原操作" }), undefined],
    [declined, "existing"],
  ] as const)("结果未知或已有上传单时保留原操作 %#", async (error, uploadId) => {
    const wrapper = await failedUpload(error, uploadId);
    expect(wrapper.text()).toContain("核对并续办");
    expect(wrapper.get("input").element.disabled).toBe(true);
    expect(wrapper.get("button").element.disabled).toBe(true);
    expect(wrapper.get("select").element.disabled).toBe(true);
    wrapper.unmount();
  });
});
