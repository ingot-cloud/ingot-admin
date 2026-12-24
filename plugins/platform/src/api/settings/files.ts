import { request, requestFileBinary, fileSegment, type R, type FileSize } from "@ingot/admin-core";
import type {
  FilePage,
  ManagedFile,
  ManagedFilePage,
  FileDetail,
  Statistics,
  ManagedReference,
  Template,
  PolicyDetail,
  PolicyDraft,
  Impact,
  Storage,
  StorageCreate,
  StoragePatch,
  StorageQuota,
  QuotaInput,
  HistoryPage,
  CleanupJob,
  ActionInput,
  ActionResult,
  FilePatch,
  BatchInput,
  BatchResult,
  Filters,
} from "@/models/files";
const root = "/api/file/v1/platform";
const files = root + "/files";
const policies = root + "/policies";
const path = (id: string) => files + "/" + fileSegment(id);
const read = (signal?: AbortSignal) => ({ signal, feedback: "silent" as const });
const write = (id: string) => ({ headers: { "Idempotency-Key": id } });
export function FilePageAPI(
  filters: Filters,
  trash = false,
  signal?: AbortSignal,
): Promise<R<ManagedFilePage>> {
  return request.get(trash ? root + "/trash" : files, filters, read(signal));
}
export function FileStatisticsAPI(filters: Filters, signal?: AbortSignal): Promise<R<Statistics>> {
  return request.get(files + "/statistics", filters, read(signal));
}
export function ManagedFileAPI(id: string, signal?: AbortSignal): Promise<R<FileDetail>> {
  return request.get(path(id), undefined, read(signal));
}
export function FileReferencesAPI(
  id: string,
  page: number,
  signal?: AbortSignal,
): Promise<R<FilePage<ManagedReference>>> {
  return request.get(path(id) + "/references", { page, pageSize: 20 }, read(signal));
}
export function ManagedContentAPI(
  id: string,
  refId: string,
  op: "preview" | "download",
  signal: AbortSignal,
  size?: FileSize,
  target?: import("@ingot/admin-core").FileTarget,
): Promise<R<Blob>> {
  const q = new URLSearchParams({ refId: fileSegment(refId) });
  if (op === "preview" && size) q.set("size", size);
  return requestFileBinary(path(id) + "/" + op + "?" + q, { signal, target });
}
export function FileSettingsAPI(id: string, body: FilePatch, key: string): Promise<R<ManagedFile>> {
  return request.patch(path(id), body, write(key));
}
export function FileActionAPI(
  id: string,
  body: ActionInput,
  key: string,
): Promise<R<ActionResult>> {
  return request.post(path(id) + "/actions", body, write(key));
}
export function FileBatchAPI(body: BatchInput, key: string): Promise<R<BatchResult>> {
  return request.post(files + "/batch", body, write(key));
}
export function PoliciesAPI(
  filters: Filters,
  signal?: AbortSignal,
): Promise<R<FilePage<Template>>> {
  return request.get(policies, filters, read(signal));
}
export function PolicyAPI(id: string, signal?: AbortSignal): Promise<R<PolicyDetail>> {
  return request.get(policies + "/" + fileSegment(id), undefined, read(signal));
}
export function PreviewPolicyAPI(
  id: string,
  draft: PolicyDraft,
  signal?: AbortSignal,
): Promise<R<Impact>> {
  return request.post(policies + "/" + fileSegment(id) + "/preview", draft, {
    ...read(signal),
    progress: "silent",
  });
}
export function SavePolicyAPI(
  id: string,
  body: PolicyDraft & { reason: string; previewId: string },
  key: string,
): Promise<R<Template>> {
  return request.patch(policies + "/" + fileSegment(id), body, write(key));
}
export function StoragesAPI(filters: Filters, signal?: AbortSignal): Promise<R<FilePage<Storage>>> {
  return request.get(root + "/storages", filters, read(signal));
}
export function CreateStorageAPI(body: StorageCreate, key: string): Promise<R<Storage>> {
  return request.post(root + "/storages", body, write(key));
}
export function UpdateStorageAPI(id: string, body: StoragePatch, key: string): Promise<R<Storage>> {
  return request.patch(root + "/storages/" + fileSegment(id), body, write(key));
}
export function StorageQuotasAPI(
  filters: Filters,
  signal?: AbortSignal,
): Promise<R<FilePage<StorageQuota>>> {
  return request.get(root + "/quotas", filters, read(signal));
}
export function SetStorageQuotaAPI(
  id: string,
  body: QuotaInput,
  key: string,
): Promise<R<StorageQuota>> {
  return request.put(root + "/storages/" + fileSegment(id) + "/quota", body, write(key));
}
export function FileAuditsAPI(filters: Filters, signal?: AbortSignal): Promise<R<HistoryPage>> {
  return request.get(
    "/api/bff/v1/audits",
    { ...filters, domain: "PLATFORM", source: "FILE" },
    read(signal),
  );
}
interface OverviewPage {
  items: {
    source: "IAM" | "FILE";
    id: string;
    occurredAt: string;
    actor: string;
    actorId?: string;
    action: string;
    result: string;
    target: string;
  }[];
  nextCursor?: string;
}
export function AuditOverviewAPI(filters: Filters, signal: AbortSignal): Promise<R<OverviewPage>> {
  return request.get(
    "/api/bff/v1/audits",
    { ...filters, domain: "PLATFORM", source: "ALL" },
    read(signal),
  );
}
export function CleanupJobAPI(id: string, signal?: AbortSignal): Promise<R<CleanupJob>> {
  return request.get(root + "/jobs/" + fileSegment(id), undefined, read(signal));
}

export function MigrateStorageAPI(
  id: string,
  body: { expectedVersion: string; targetStorageId: string; reason: string },
  key: string,
): Promise<R<{ jobId: string }>> {
  return request.post(root + "/storages/" + fileSegment(id) + "/migrations", body, write(key));
}
export function MigrationJobAPI(
  id: string,
  signal: AbortSignal,
): Promise<R<Omit<CleanupJob, "kind"> & { kind: "MIGRATE" }>> {
  return request.get(root + "/jobs/" + fileSegment(id), undefined, read(signal));
}
export function FileSharesAPI(
  filters: Filters,
  signal?: AbortSignal,
): Promise<R<FilePage<import("@ingot/admin-core").FileShare>>> {
  return request.get(root + "/shares", filters, read(signal));
}
