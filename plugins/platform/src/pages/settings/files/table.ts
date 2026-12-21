import type { TableHeaderRecord } from "@ingot/admin-core";
import type { FileAction } from "@/models/files";
import { formatDateTime } from "@ingot/shared";
export const purposes: Record<string, string> = {
  MEMBER_AVATAR: "成员头像",
  TENANT_LOGO: "组织标志",
  APPLICATION_ICON: "应用图标",
  EXPORT_FILE: "导出文件",
  IMPORT_FILE: "导入文件",
  BUSINESS_ATTACHMENT: "业务附件",
  PUBLIC_RESOURCE: "公开资源",
};
export const states: Record<string, string> = {
  STAGED: "待绑定",
  ACTIVE: "正常",
  ORPHAN: "已解绑",
  DISABLED: "已停用",
  TRASHED: "已回收",
  PURGING: "清理中",
  PURGED: "已清理",
};
export const modes: Record<string, string> = {
  PRIVATE: "私有",
  SHARED: "允许分享",
  PUBLIC: "公开",
};
export const actions: Record<FileAction, string> = {
  DISABLE: "停用",
  ENABLE: "启用",
  DELETE: "移入回收站",
  RESTORE: "恢复",
  PURGE: "永久删除",
  PUBLISH: "发布",
  UNPUBLISH: "撤下",
};
export const reasons: Record<string, string> = {
  SOURCE_LIMIT: "受来源权限限制",
  POLICY_LIMIT: "受用途策略限制",
  FILE_STATE: "当前状态不可读",
  TIME_WINDOW: "不在访问时段内",
  IN_USE: "业务使用中，请先在来源解除关联",
  OUT_OF_SCOPE: "超出授权范围",
};
export const options = (dict: Record<string, string>, all = false) => [
  ...(all ? [{ label: "全部", value: "" }] : []),
  ...Object.entries(dict).map(([value, label]) => ({ value, label })),
];
export function bytes(value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const i = Math.max(0, Math.min(4, Math.floor(Math.log(Math.max(n, 1)) / Math.log(1024))));
  return (
    (n / 1024 ** i).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) +
    " " +
    ["B", "KiB", "MiB", "GiB", "TiB"][i]
  );
}
export const time = (v: unknown) => (v ? formatDateTime(String(v)) : "—");
export const headers = (trash: boolean): TableHeaderRecord[] => [
  ...(!trash ? [{ type: "selection" as const, width: "44", headerCheckbox: true }] : []),
  { prop: "filename", label: "文件名", minWidth: "190", required: true },
  { prop: "size", label: "大小", width: "112", transform: bytes },
  { prop: "purpose", label: "用途", width: "106", transform: (v) => purposes[String(v)] },
  { prop: "tenantId", label: "所属组织", minWidth: "116", transform: (v) => v ?? "平台" },
  { prop: "uploaderLabel", label: "上传者", minWidth: "110", transform: (v) => v ?? "—" },
  { prop: "status", label: "状态", width: "100" },
  { prop: "effectiveAccess", label: "访问方式", width: "108", transform: (v) => modes[String(v)] },
  {
    prop: trash ? "trashedAt" : "createdAt",
    label: trash ? "移入时间" : "上传时间",
    minWidth: "170",
    transform: time,
  },
  ...(trash
    ? [{ prop: "purgeAfter", label: "最早清理时间", minWidth: "170", transform: time }]
    : []),
  { prop: "actions", label: "操作", width: "194", fixed: "right", required: true },
];
