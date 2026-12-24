import { ref } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@ingot/admin-core";
import FileWorkspace from "./FileWorkspace.vue";

const get = vi.hoisted(() => vi.fn());
const version = ref("v1");
vi.mock("@ingot/admin-core", async (original) => ({
  ...(await original<typeof import("@ingot/admin-core")>()),
  request: { get },
  fileReceiptScope: () => undefined,
  useCapabilities: () => ({
    contextEpoch: ref(1),
    version,
    unavailable: ref(false),
    hasAction: () => true,
  }),
}));
vi.mock("@/pages/iam/personnel/iamMemberOptions", () => ({ loadPlatformMemberOptions: vi.fn() }));
vi.mock("@ingot/admin-common", () => ({ IamAction: {}, usePlatformTenantOptions: () => ({}) }));

function trashPage() {
  return mount(FileWorkspace, {
    props: { trash: true },
    global: {
      plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]],
      stubs: {
        InPageFrame: { template: "<main><slot/></main>" },
        InPageHeader: true,
        InTable: {
          props: ["data"],
          methods: { clearSelection() {} },
          template: `<section>
            <slot name="title"/>
            <button class="next" @click="$emit('handle-current-change',{value:2})">下一页</button>
            <div v-for="item in data" :key="item.fileId">
              <slot name="filename" :item="item"/><slot name="status" :item="item"/>
            </div>
          </section>`,
        },
        ElAlert: { props: ["title"], template: "<aside>{{title}}<slot/></aside>" },
        InButton: { template: "<button><slot/></button>" },
        ElTag: { template: "<span><slot/></span>" },
        ElDatePicker: true,
        ElDrawer: true,
        ElDropdown: true,
        ElDropdownItem: true,
        ElDropdownMenu: true,
        ElInput: true,
        ElText: true,
        InFilterPanel: true,
        InPageSelect: true,
        InPicker: true,
        InTableColumnSetting: true,
      },
    },
  });
}

const page = {
  data: {
    items: [{ fileId: "f", status: "PURGING", cleanupJobId: "job", operations: [] }],
    total: 1,
  },
};
afterEach(() => {
  get.mockReset();
  version.value = "v1";
});

describe("文件回收站", () => {
  it.each([403, 404])("作业查询临时失败可重试，重新聚焦收到 %i 后不保留旧进度", async (status) => {
    const job = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ kind: "http", status: 503, message: "故障" }))
      .mockResolvedValueOnce({ data: { jobId: "job", state: "RUNNING", processed: 0, total: 1 } })
      .mockRejectedValueOnce(new ApiError({ kind: "http", status, message: "拒绝" }));
    get.mockImplementation((path: string) =>
      path.endsWith("/trash") ? Promise.resolve(page) : job(path),
    );
    const wrapper = trashPage();
    try {
      await flushPromises();
      expect(wrapper.text()).toContain("受限文件");
      await wrapper.get("section div button").trigger("click");
      await flushPromises();
      expect(wrapper.text()).toContain("清理作业 · 暂时无法获取数据");
      await wrapper.get("aside button").trigger("click");
      await flushPromises();
      expect(wrapper.text()).toContain("处理中 0/1");
      window.dispatchEvent(new Event("focus"));
      await flushPromises();
      expect(wrapper.text()).toContain("清理作业 · 没有权限或记录已不可见");
      expect(wrapper.text()).not.toContain("处理中 0/1");
      expect(wrapper.find("aside button").exists()).toBe(false);
      expect(job).toHaveBeenCalledTimes(3);
      expect(job).toHaveBeenCalledWith("/api/file/v1/platform/jobs/job");
    } finally {
      wrapper.unmount();
    }
  });
  it("末页清空后回到有效页，权限切换后的空列表不保留上一页记录", async () => {
    get.mockImplementation((_path, q) =>
      Promise.resolve(
        version.value !== "v1"
          ? { data: { items: [], total: 0 } }
          : q.page === 2
            ? { data: { items: [], total: 1 } }
            : page,
      ),
    );
    const wrapper = trashPage();
    try {
      await flushPromises();
      await wrapper.get(".next").trigger("click");
      await flushPromises();
      expect(get.mock.calls.map((c) => c[1].page)).toEqual([1, 2, 1]);
      expect(wrapper.text()).toContain("清理进度");
      version.value = "v2";
      await flushPromises();
      expect(wrapper.text()).toContain("共 0 项");
      expect(wrapper.text()).not.toContain("清理进度");
    } finally {
      wrapper.unmount();
    }
  });
});
