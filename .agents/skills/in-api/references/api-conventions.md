# API 模块与业务请求

每个资源域在所属插件 `src/api/` 下维护模块，路径前缀用模块常量。函数名以 API 结尾，如 `PlatformMemberPageAPI`、`PlatformMemberDetailAPI`、`PlatformMemberUpdateAPI`。显式返回 `Promise<R<T>>`，保留响应外层，页面或 Query 取 data。业务成功码由拦截器处理。按接口契约区分常规业务响应、文件与公钥清单。

## 插件示例

以下是[平台成员 API](../../../../plugins/platform/src/api/iam/personnel.ts)中的详情读取写法。插件的 `@/` 指向自身 src。公共请求、R 和 RequestOptions 从 admin-core 导入，IAM 模型复用 admin-common。管理台内部 transport 由 admin-core 配置，同源登录复用注入的 Http。

```ts
import { request, type R, type RequestOptions } from "@ingot/admin-core";
import { IAM_API_PREFIX, type MemberRecord, type ResourceDetail } from "@ingot/admin-common";

const MEMBER_PATH = `${IAM_API_PREFIX}/v1/platform/members`;

export function PlatformMemberDetailAPI(
  id: string,
  options?: RequestOptions,
): Promise<R<ResourceDetail<MemberRecord>>> {
  return request.get<ResourceDetail<MemberRecord>>(`${MEMBER_PATH}/${id}`, undefined, options);
}
```

## 参数与字段

- [filterParams](../../../../packages/admin-core/src/utils/object.ts) 会就地将已有键的 undefined 和空字符串等转为 null，保留数字和布尔值。对查询先取副本，按实际接口决定是否转换。创建和完整更新按 DTO 的必填、缺省和清空语义组装。
- 局部更新不能无条件调用 filterParams。按实际编辑事件构造增量，未修改的键省略。仅允许清空的字段显式提交 null，空字符串遵循字段契约，保留 expectedVersion 和必要的关系差量。按[字段策略](../../../../specs/current/common/field-access-control/spec.md)使用 fieldTextDraft / fieldTextPatch。隐藏、只读和未编辑的脱敏字段不提交。允许修改的脱敏字段只发用户新输入，不回传掩码。
- 图片表单在选择时本地预览，每个弹窗独立使用 [useImageSaveForm](../../../../packages/admin-core/src/files/useImageSaveForm.ts)。[ImageSaveForm](../../../../packages/admin-core/src/api/common/businessImage.ts) 按 ImagePurpose 和目标 ID 在 File 建单、上传并完成，随后通过 IAM 或 Member 保存业务字段。预览请求用 withoutLocalImage 排除本地数据。核对省略、原字段 null、仅发 avatarUploadId 或 iconUploadId 三种 JSON。示例见[应用图标](../../../../plugins/platform/src/api/iam/catalog.ts)和[租户头像](../../../../plugins/org/src/api/iam/directory.ts)。
- 使用 [共享 File API](../../../../packages/admin-core/src/api/common/files.ts) 和 [FC1 副本](../../../../specs/changes/archive/2026/20261216-common-file-center/API.md)。图片和下载以 FileRef 为准，不拼接 OSS 地址。File 和业务提交分别核对权限、操作号、加密边界及取消。查单校验原操作、上传会话和终态。切换身份时隔离迟到结果，首次分享地址不进 Query、路由、日志或持久存储。
- 回归时检查非法字段、脱敏、用途错配、取消、版本冲突、挑战后显式继续及响应丢失。使用[分片回归](../../../../packages/admin-core/src/files/multipart.test.ts)与[平台浏览器场景](../../../../apps/admin-platform/e2e/file-extensions.spec.ts)核对只写一次。

## 请求选项和提示

`signal` 透传取消请求。`feedback: "silent"` 关闭普通全局提示，`progress: "silent"` 不计入前台进度。Query 与 Mutation 使用框架的静默请求和统一错误处理，命令式写入默认保留全局反馈。调用方自行处理时只提示一次，按 ApiError 的 code、kind、status 区分取消、业务拒绝与传输失败。身份错误按[会话规范](session-context.md)处理，不在页面自行刷新令牌。
