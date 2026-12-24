import type { TableHeaderRecord } from "@ingot/admin-core";
export const tableHeaders: TableHeaderRecord[] = [
  { label: "时间", prop: "timestamp", minWidth: 180, showOverflowTooltip: true, required: true },
  { label: "操作者", prop: "actor", minWidth: 160 },
  { label: "操作", prop: "changeType", minWidth: 120, required: true },
  { label: "目标", prop: "target", minWidth: 210, showOverflowTooltip: true },
  { label: "变更摘要", prop: "changeSummary", minWidth: 320 },
];

export const AUDIT_PAGE_SIZES = [20, 50, 100];
