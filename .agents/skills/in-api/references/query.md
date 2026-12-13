# 服务端读取与分页

[网络与 Query 基线](../../../../specs/current/packages/network-query/spec.md)适用于列表、详情、树和选项。Pinia 保存客户端 UI、权限与会话。登录、挑战、上传、下载和口令操作保持命令式调用。

## API → Query → 页面

1. 在 API 同目录建 `*.query.ts`。普通分页用 `createPageQueryOptions`，IAM 用 `createIamPageQueryOptions`，API 内按契约使用 toIamListParams 和 mapIamPage 转换。参考[平台成员](../../../../plugins/platform/src/api/iam/personnel.query.ts)与[字典](../../../../plugins/platform/src/api/settings/dictionaries.query.ts)。
2. 复用 `createResourceQueryKeys(domain, resource)`。列表和详情分别使用 list、detail。嵌套键由 detail 或 all 继续追加，如 `[...keys.all, "tree", params]`，不假设有 trees 方法。按查询语义带上范围、目标和筛选条件。
3. 参数使用 [snapshotQueryParams](../../../../packages/admin-core/src/query/snapshot.ts) 创建不可变键快照，敏感字段只进指纹。`email` 和 `keyword` 不在默认匹配范围内。若可能含邮箱或手机号，使用 `snapshotQueryParams(input, ["email", "keyword"])`。[IAM 分页工厂](../../../../packages/admin-common/src/api/iam/page-options.ts)第三参只支持 staleTime。需要自定义快照时保留 contextEpoch、domain、tenantId、memberId、分页与筛选维度。queryFn 使用完整条件和 `silentQueryRequest(signal)`，只缓存 data。命令式读缓存用 `queryAdminData`，避免旧的 fetchQuery、prefetchQuery 和 ensureQueryData。
4. 列表用 [useServerPaging](../../../../packages/admin-core/src/query/paging.ts)。输入与提交条件分离，无参 fetchData 或 search 回到第一页。分页器会覆盖 Query 的 `enabled`，在分页参数里显式检查当前 Tab、身份、`!unavailable.value`、操作权限和所需字段上下文。loading 绑定 fetching。参考[平台成员 useOps](../../../../plugins/platform/src/pages/iam/personnel/useOps.ts)。
5. 写入成功按关联键失效列表、详情和候选。普通写请求不自动重试，身份变更清理旧查询和草稿。验证并发去重、翻页、失败重试、取消无提示和旧结果隔离。

```ts
import { createIamPageQueryOptions } from "@ingot/admin-common";
import { createResourceQueryKeys } from "@ingot/admin-core";
import { PlatformMemberPageAPI } from "./personnel";

export const platformMemberQueryKeys = createResourceQueryKeys("iam-platform", "member");
export const PlatformMemberPageQueryOptions = createIamPageQueryOptions(
  platformMemberQueryKeys,
  PlatformMemberPageAPI,
);
```

## 关联列表

已绑定集合使用独立分页接口，如组成员用 `PlatformGroupMembersAPI`。候选与已绑定分别取数。ids 仅用于已有少量 ID 的表单回显，不用父列表或循环翻页拼全集。分页、游标、树及 Tab 规则见[列表规范](../../in-ui/references/list-page.md)。
