import type { TableHeaderRecord } from "@ingot/admin-core";
import { time } from "../files/table";

export const states = { ACTIVE: "生效中", EXPIRED: "已过期", REVOKED: "已撤销" };
export const headers: TableHeaderRecord[] = [
  { prop: "fileId", label: "文件编号", minWidth: "220" },
  { prop: "id", label: "分享编号", minWidth: "210" },
  { prop: "creatorLabel", label: "创建人", minWidth: "110", transform: (v) => v || "—" },
  { prop: "createdAt", label: "创建时间", minWidth: "172", transform: time },
  { prop: "expiresAt", label: "到期时间", minWidth: "172", transform: time },
  { prop: "state", label: "状态", minWidth: "100" },
  { prop: "actions", label: "操作", width: "86", fixed: "right" },
];
