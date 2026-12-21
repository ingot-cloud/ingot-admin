import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import InAvatar from "./InAvatar.vue";

describe("InAvatar", () => {
  it("无头像时圆圈显示姓名最后一个字", () => {
    const wrapper = mount(InAvatar, {
      props: { name: "欧阳修" },
    });
    expect(wrapper.get(".in-avatar__fallback").text()).toBe("修");
    expect(wrapper.get(".in-avatar-field__name").text()).toBe("欧阳修");
    expect(wrapper.find(".in-avatar__image").exists()).toBe(false);
    wrapper.unmount();
  });

  it("拒绝外部图片并保留姓名", () => {
    const wrapper = mount(InAvatar, {
      props: { name: "王超", src: "https://example.com/a.png" },
    });
    expect(wrapper.find("img").exists()).toBe(false);
    expect(wrapper.find(".in-avatar__fallback").exists()).toBe(true);
    expect(wrapper.get(".in-avatar-field__name").text()).toBe("王超");
    wrapper.unmount();
  });

  it("showAvatar 为 false 时只显示文本", () => {
    const wrapper = mount(InAvatar, {
      props: { name: "王超", src: "https://example.com/a.png", showAvatar: false },
    });
    expect(wrapper.find(".in-avatar").exists()).toBe(false);
    expect(wrapper.get(".in-avatar-field__name").text()).toBe("王超");
    wrapper.unmount();
  });

  it("color 覆盖默认主题色", () => {
    const wrapper = mount(InAvatar, {
      props: { name: "池鑫", color: "#8b5cf6" },
    });
    expect(wrapper.get(".in-avatar").attributes("style")).toContain("--in-avatar-color: #8b5cf6");
    wrapper.unmount();
  });

  it("size=lg 使用大号头像 Token", () => {
    const wrapper = mount(InAvatar, {
      props: { name: "王超", size: "lg" },
    });
    expect(wrapper.get(".in-avatar").attributes("style")).toContain(
      "--in-avatar-size: var(--in-avatar-size-lg)",
    );
    wrapper.unmount();
  });

  it("showName 为 false 时仍用姓名生成缩写", () => {
    const wrapper = mount(InAvatar, {
      props: { name: "王超", showName: false },
    });
    expect(wrapper.get(".in-avatar__fallback").text()).toBe("超");
    expect(wrapper.find(".in-avatar-field__name").exists()).toBe(false);
    wrapper.unmount();
  });

  it("avatar 作为 src 别名", () => {
    const wrapper = mount(InAvatar, {
      props: { name: "王超", avatar: "/logo.png" },
    });
    expect(wrapper.find("img").exists()).toBe(false);
    wrapper.unmount();
  });

  it("图片加载失败时回退到姓名最后一个字", async () => {
    const wrapper = mount(InAvatar, {
      props: { name: "欧阳修", src: "data:image/png;base64,AAAA", draft: true },
    });
    await wrapper.get("img").trigger("error");
    expect(wrapper.find("img").exists()).toBe(false);
    expect(wrapper.get(".in-avatar__fallback").text()).toBe("修");
    wrapper.unmount();
  });
});
