import { newEnumExt, useEnum, type TableHeaderRecord } from "@ingot/admin-core";
import { formatDateTime } from "@ingot/shared";
import { JwtKeyStatus, JwtOperationStatus } from "@/models/jwtKey";

export const keyStatus = useEnum([
  newEnumExt(JwtKeyStatus.Signing, "签名中", "success"),
  newEnumExt(JwtKeyStatus.Prepared, "待启用", "primary"),
  newEnumExt(JwtKeyStatus.Verify, "仅验签", "warning"),
  newEnumExt(JwtKeyStatus.Revoked, "已吊销", "danger"),
  newEnumExt(JwtKeyStatus.Retired, "已退役", "info"),
]);

export const operationStatus = useEnum([
  newEnumExt(JwtOperationStatus.Pending, "待签批或执行", "warning"),
  newEnumExt(JwtOperationStatus.Replacing, "已吊销，待补钥", "warning"),
  newEnumExt(JwtOperationStatus.Applied, "本站已执行", "success"),
  newEnumExt(JwtOperationStatus.Conflict, "版本冲突", "danger"),
  newEnumExt(JwtOperationStatus.Expired, "申请已过期", "info"),
]);

export function displayTime(value: string | null) {
  return value ? formatDateTime(value) : "—";
}

export const keyColumns: TableHeaderRecord[] = [
  { prop: "status", label: "状态", width: "104" },
  { prop: "kid", label: "密钥 ID（kid）", minWidth: "326" },
  { prop: "expiresAt", label: "签名截止", minWidth: "168", transform: displayTime },
  { prop: "retireAfter", label: "验签保留至", minWidth: "168", transform: displayTime },
];

export const operationColumns: TableHeaderRecord[] = [
  { prop: "status", label: "进度", width: "135" },
  { prop: "action", label: "操作", width: "90" },
  { prop: "requestId", label: "工单号", minWidth: "326" },
  { prop: "requestedAt", label: "申请时间", minWidth: "168", transform: displayTime },
  { prop: "details", label: "详情", width: "104", fixed: "right" },
];
