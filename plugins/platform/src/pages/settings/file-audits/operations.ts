import { actions } from "../files/table";
export const operationNames: Record<string, string> = {
  ...actions,
  PREVIEW: "授权预览",
  DOWNLOAD: "授权下载",
  CONFIGURE: "调整文件",
  UPDATE_POLICY: "调整模板",
  TRASH: "移入回收站",
  AUTO_TRASH: "自动回收",
  AUTO_PURGE: "自动清理",
  UPLOAD: "上传",
  STORAGE_CREATE: "新建空间",
  STORAGE_UPDATE: "更新空间",
  STORAGE_QUOTA: "调整配额",
  STORAGE_MIGRATE: "迁移空间",
  SHARE_CREATE: "创建分享",
  SHARE_REVOKE: "撤销分享",
  SHARE_DOWNLOAD: "分享取件",
};
export const outcomes: Record<string, string> = {
  AUTHORIZED: "允许取件",
  COMMITTED: "已提交",
  FAILED: "失败",
  SUCCEEDED: "已完成",
  QUEUED: "等待执行",
};
