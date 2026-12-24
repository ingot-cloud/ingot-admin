import type { FileSize } from "@ingot/admin-core";

export interface FilePage<T> {
  operations?: string[];
  items: T[];
  page: number;
  pageSize: number;
  total: string;
}
export interface Capabilities {
  operations: string[];
}
export type Access = "PRIVATE" | "SHARED" | "PUBLIC";
export type FileState =
  "STAGED" | "ACTIVE" | "DISABLED" | "ORPHAN" | "TRASHED" | "PURGING" | "PURGED";
export interface Overrides {
  access?: Exclude<Access, "PUBLIC">;
  accessibleFrom?: string;
  accessibleUntil?: string;
}
export interface Effective extends Capabilities {
  effectiveAccess: Access;
  effectiveAccessibleFrom?: string;
  effectiveAccessibleUntil?: string;
  restrictionReasons: string[];
}
export interface ManagedFile extends Effective {
  fileId: string;
  version: string;
  filename?: string;
  contentType: string;
  size: number;
  tenantId?: string;
  ownerLabel?: string;
  uploaderLabel?: string;
  purpose: string;
  storageId: string;
  status: FileState;
  policyId: string;
  policyVersion: string;
  overrides: Overrides;
  retainUntil?: string;
  createdAt: string;
  trashedAt?: string;
  purgeAfter?: string;
  cleanupJobId?: string;
}
export interface ManagedFilePage extends FilePage<ManagedFile> {
  multipartEnabled?: boolean;
}
export interface FileDetail extends ManagedFile {
  publicPath?: string;
  updatedAt: string;
  referenceCount?: string;
  variants: { size: FileSize; bytes: number }[];
}
export interface ManagedReference extends Effective {
  refId: string;
  source: string;
  resource: string;
  targetLabel?: string;
  field: string;
  boundAt: string;
}
export interface Statistics {
  count: string;
  bytes: string;
  uploadedToday: string;
  pendingCleanup: string;
  asOf: string;
}
export interface PolicyFields {
  name: string;
  access: Access;
  allowShare: boolean;
  allowedTypes: string[];
  maxBytes: number;
  sizes: FileSize[];
  uploadTtlSeconds: number;
  multipartTtlSeconds?: number;
  shareMaxSeconds: number;
  retentionDays?: number | null;
  orphanDays: number;
  trashDays: number;
}
export interface Template extends PolicyFields, Capabilities {
  id: string;
  version: string;
  purpose: string;
}
export interface PolicyDetail extends Template {
  limits: {
    accessModes: Access[];
    canShare: boolean;
    maxBytes: number;
    allowedTypes: string[];
    maxUploadTtlSeconds: number;
    maxMultipartTtlSeconds?: number;
    maxShareSeconds: number;
    sizes: FileSize[];
    maxRetentionDays?: number;
  };
}
export type PolicyDraft = Partial<PolicyFields> & { expectedVersion: string };
export interface Impact {
  previewId: string;
  expiresAt: string;
  affectedFiles: string;
  affectedShares: string;
  conflicts: string[];
}
export interface Storage extends Capabilities {
  id: string;
  name: string;
  version: string;
  driver: "MINIO" | "RUSTFS";
  configRef: string;
  status: "ACTIVE" | "DRAINING" | "DISABLED";
  usedBytes: number;
  quotaBytes?: number;
}
export interface StorageCreate {
  name: string;
  driver: Storage["driver"];
  configRef: string;
  quotaBytes?: number;
  reason: string;
}
export interface StoragePatch {
  expectedVersion: string;
  name?: string;
  status?: Storage["status"];
  quotaBytes?: number | null;
  reason: string;
}
export interface StorageQuota {
  id: string;
  tenantId?: string;
  storageId: string;
  version: string;
  limitBytes: number;
  usedBytes: number;
  reservedBytes: number;
}
export interface QuotaInput {
  tenantId?: string;
  expectedVersion: string;
  limitBytes: number;
  reason: string;
}
export interface Audit {
  targetId?: string;
  changes?: { before: Record<string, unknown>; after: Record<string, unknown> };
  id: string;
  occurredAt: string;
  requestId: string;
  actorLabel?: string;
  actorId?: string;
  fileId?: string;
  action: string;
  result: string;
  reason?: string;
}
export interface HistoryPage {
  retention?: {
    enabled: boolean;
    readDays: number;
    operationDays: number;
    criticalDays: number;
    archiveDays: number;
  };
  items: Audit[];
  nextCursor?: string;
}
export interface CleanupJob {
  jobId: string;
  kind: "PURGE";
  retryAt?: string;
  state: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
  processed: number;
  total: number;
  errorCode?: string;
}
export type FileAction =
  "ENABLE" | "DISABLE" | "PUBLISH" | "UNPUBLISH" | "DELETE" | "RESTORE" | "PURGE";
export interface ActionInput {
  action: FileAction;
  expectedVersion: string;
  expectedPolicyVersion?: string;
  reason: string;
  confirmation?: string;
}
export interface FilePatch {
  expectedVersion: string;
  expectedPolicyVersion: string;
  reason: string;
  policyId?: string;
  targetPolicyVersion?: string;
  access?: Overrides["access"] | null;
  accessibleFrom?: string | null;
  accessibleUntil?: string | null;
}
export interface ActionResult {
  fileId: string;
  status: FileState;
  version: string;
  jobId?: string;
  publicPath?: string;
}
export interface BatchInput {
  action: "DELETE" | "SET_POLICY";
  items: { fileId: string; expectedVersion: string; expectedPolicyVersion?: string }[];
  reason: string;
  policyId?: string;
  targetPolicyVersion?: string;
}
export interface BatchResult {
  items: { fileId: string; ok: boolean; status?: FileState; errorCode?: string }[];
}
export type Filters = Record<string, string | number | undefined>;
