---
name: in-ui
description: 实现或审查 ingot-admin 的列表与 Tab、配置表单、实体选择与勾选、导入导出和批量交互。
---

# 管理台页面交互

按用户操作区分列表筛选、表单录入和已选回显。新增入口查[页面注册](../in-coding-standards/references/architecture.md)，涉及服务端请求或缓存查 [in-api](../in-api/SKILL.md)。

| 场景 | 选择与参考 |
| --- | --- |
| 列表筛选、关联分页、树取数、详情 Tab | [列表与 Tab](references/list-page.md)。工具栏单选用 InPicker，远程筛选保留分页控件，只请求当前 Tab。 |
| 整页配置、混合页的配置 Tab、表单占位 | [表单布局](references/form-layout.md)。配置正文用 InFormContent，固定枚举用 InSelect 等枚举控件。 |
| 表单选择成员、角色、资源、部门等实体 | [候选对话框](references/entity-picker-interactions.md)。单选单栏、多选双栏，确认才回填草稿。 |
| 租户表单选人 | 在候选规则上补充[组织成员选择](references/tenant-member-picker.md)，部门只导航，不勾选。 |
| 已选内容与标签 | [InSelectionField 和 InSelectionTag](references/selection-field.md)，不自绘录入框。 |
| 复选、单选与树展开 | [全局样式](references/choice-controls.md)，复用 el-checkbox、el-radio 和全局三角。 |
| 导入、导出、模板、批量改关系 | [批量操作](references/batch-import-export.md)。导出进入下载中心，导入页内轮询。 |

在目标宿主按场景验证加载、空态、失败重试、权限变化、取消不写、键盘操作、窄屏、明暗主题、分页末页和迟到响应。页面交互和后端授权分别记录。
