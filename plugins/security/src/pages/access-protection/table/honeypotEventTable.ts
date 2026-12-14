import type { TableHeaderRecord } from "@ingot/admin-core";
import { formatDateTime } from "@ingot/shared";

export const HONEYPOT_TABLE_ID = "security-access-honeypot-event";

const text = (value: unknown): string => (typeof value === "string" && value ? value : "—");
const entry = (value: unknown): string => {
  if (value === "platform-admin") return "平台";
  if (value === "tenant-admin") return "租户";
  return "—";
};

export const honeypotEventHeaders: TableHeaderRecord[] = [
  { label: "发生时间", prop: "occurredAt", minWidth: "175", transform: formatDateTime },
  { label: "入口", prop: "appId", width: "88", transform: entry },
  { label: "来源 IP", prop: "clientIp", minWidth: "165", transform: text },
  { label: "请求方法", prop: "method", width: "100", transform: text },
  { label: "网关路径", prop: "path", minWidth: "180", transform: text },
  { label: "接收时间", prop: "receivedAt", minWidth: "175", transform: formatDateTime },
];
