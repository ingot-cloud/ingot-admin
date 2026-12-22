import type { R } from "@ingot/http-client";
import { request } from "@/net";
import { FILE_PREFIX, segment } from "./transport";

export interface FileShare {
  id: string;
  version: string;
  fileId: string;
  refId: string;
  createdAt: string;
  expiresAt: string;
  creatorLabel?: string;
  state: "ACTIVE" | "EXPIRED" | "REVOKED";
  operations: string[];
}
export function CreateFileShareAPI(
  refId: string,
  body: { expiresAt: string; reason: string },
  key: string,
): Promise<R<{ share: FileShare; path: string }>> {
  return request.post(FILE_PREFIX + "/references/" + segment(refId) + "/shares", body, {
    headers: { "Idempotency-Key": key },
  });
}
export function OwnFileShareAPI(id: string, signal: AbortSignal): Promise<R<FileShare>> {
  return request.get(FILE_PREFIX + "/shares/" + segment(id), undefined, {
    signal,
    feedback: "silent",
  });
}
export function RevokeFileShareAPI(row: FileShare, key: string): Promise<R<FileShare>> {
  if (!/^[1-9][0-9]{0,18}$/.test(row.version)) throw new Error("请重新查询分享版本");
  return request.delete(FILE_PREFIX + "/shares/" + segment(row.id), undefined, {
    headers: { "Idempotency-Key": key, "If-Match": '"' + row.version + '"' },
  });
}
