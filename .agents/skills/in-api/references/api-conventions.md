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
- 选择图片时本地预览，提交前调用 [stageImageField](../../../../packages/admin-core/src/api/common/oss.ts)。根据 ImagePurpose 和目标 ID 暂存到 IAM 或 Member，业务请求使用一次性 avatarUploadId 或 iconUploadId，不与相应原字段同时提交。预览请求用 withoutLocalImage 排除本地数据。既有引用可保留，明确移除按业务契约。示例见[应用图标](../../../../plugins/platform/src/api/iam/catalog.ts)和[租户头像](../../../../plugins/org/src/api/iam/directory.ts)。
- 回归时检查实际发出的 JSON，分别验证未编辑、明确清空、非法字段、脱敏值、换图、取消和版本冲突。图片暂存和后续业务写入是两个独立请求，分别核对加密标记。

## 请求选项和提示

`signal` 透传取消请求。`feedback: "silent"` 关闭普通全局提示，`progress: "silent"` 不计入前台进度。Query 与 Mutation 使用框架的静默请求和统一错误处理，命令式写入默认保留全局反馈。调用方自行处理时只提示一次，按 ApiError 的 code、kind、status 区分取消、业务拒绝与传输失败。身份错误按[会话规范](session-context.md)处理，不在页面自行刷新令牌。
