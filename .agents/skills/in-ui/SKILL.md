---
name: in-ui
description: 在 ingot-admin 实现或审查管理台列表筛选、配置表单、详情 Tab、成员和部门等实体选择器、已选标签、树与勾选控件、批量导入导出和批量改关系时使用。
---

# 管理台页面交互

先确认宿主、页面类型、权限和数据规模。新入口遵循[页面注册](../in-coding-standards/references/architecture.md)，取数遵循 [in-api](../in-api/SKILL.md)。

| 场景 | 选择与参考 |
| --- | --- |
| 列表筛选、关联分页、树取数、详情 Tab | [列表与 Tab](references/list-page.md)，工具栏单选用 InPicker，远程筛选保留相应分页控件 |
| 整页配置、混合配置 Tab、表单占位 | [表单布局](references/form-layout.md)，表单固定枚举用 InSelect 等枚举控件 |
| 业务实体录入、角色、资源、部门和权限展示 | [候选对话框](references/entity-picker-interactions.md)，单选单栏、多选双栏，确认后回填草稿 |
| 租户表单选择人员 | 同时读[组织成员选择](references/tenant-member-picker.md)，部门只导航，不勾选 |
| 已选内容与标签 | [InSelectionField 和 InSelectionTag](references/selection-field.md)，不自绘录入框 |
| 复选、单选与树展开 | [全局样式](references/choice-controls.md)，沿用 el-checkbox、el-radio 和全局三角 |
| 导入、导出、模板、批量改关系 | [批量操作](references/batch-import-export.md)，导出进入下载中心，导入页内轮询 |

验证加载、空态、失败及重试、权限变化和取消不写。按场景检查键盘操作、窄屏、浅深主题、分页末页和迟到响应。页面交互验证与后端授权验证分别记录。
