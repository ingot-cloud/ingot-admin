import type { TableHeaderRecord } from "@ingot/admin-core";
import { bytes } from "../files/table";

export const states = { ACTIVE: "使用中", DRAINING: "停止写入", DISABLED: "已停用" };
export const headers: TableHeaderRecord[] = [
  { prop: "name", label: "空间名称", minWidth: "176" },
  { prop: "driver", label: "存储驱动", minWidth: "120" },
  { prop: "configRef", label: "配置别名", minWidth: "144" },
  { prop: "status", label: "状态", minWidth: "108" },
  { prop: "usedBytes", label: "可见占用", minWidth: "128", transform: bytes },
  {
    prop: "quotaBytes",
    label: "容量上限",
    minWidth: "134",
    transform: (v) => (v === null || v === undefined ? "跟随站点" : bytes(v)),
  },
  { prop: "actions", label: "操作", width: "190", fixed: "right" },
];
export const quotaHeaders: TableHeaderRecord[] = [
  {
    prop: "tenantId",
    label: "归属",
    minWidth: "162",
    transform: (v) => (v ? "组织 " + v : "平台自用"),
  },
  { prop: "usedBytes", label: "可见占用", minWidth: "110", transform: bytes },
  { prop: "reservedBytes", label: "可见预留", minWidth: "110", transform: bytes },
  { prop: "limitBytes", label: "配额上限", minWidth: "120", transform: bytes },
  { prop: "actions", label: "操作", width: "86", fixed: "right" },
];
