# 表单与配置页面

整页配置表单及混合页面中的配置 Tab 先读[布局规范](../../../../docs/form-page-layout.md)。使用 `InFormContent`，正文默认最大宽度 840px，工作区内居中并随窄容器收缩。页头与 Tab 通栏，普通字段两列，长文本整行，操作区右对齐。预览和编辑复用布局。列表、抽屉和局部表单沿用自身容器，业务页不复制默认限宽。导入导出按[专项布局](batch-import-export.md)执行。

## 表单占位

表单、抽屉、对话框里的录入控件都必须带 `placeholder`，不能只靠 label。列表搜索框的「搜索…」是另一条规则，见[列表规范](list-page.md)。

- 文本、多行、数字：`请输入{字段}`。有约束时写进占位，如「发布后不可改」「可空」
- 枚举下拉（`el-select` / `el-tree-select` / `InSelect`）：`请选择{字段}`。`InSelect` 的 `placeholder` 会传到内部 `el-select`，调用处必须传入
- 远程分页筛选注明选择对象。业务实体录入按[实体候选](entity-picker-interactions.md)打开对话框，不沿用筛选下拉
- 只读禁用输入框写「不可修改」或已经确定的含义，不要写成还能录入
- 开关、复选框、单选按钮、纯文本展示不是录入框，不要求 `placeholder`
- 已选实体的回显不是普通输入框：用 `InSelectionField`，规则见 [selection-field.md](selection-field.md)
