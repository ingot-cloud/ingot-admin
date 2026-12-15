export enum JwtKeyMode {
  Direct = "DIRECT",
  Approval = "APPROVAL",
  ReadOnly = "READ_ONLY",
}

export enum JwtKeyStatus {
  Signing = "SIGNING",
  Prepared = "PREPARED",
  Verify = "VERIFY",
  Revoked = "REVOKED",
  Retired = "RETIRED",
}

export enum JwtOperationStatus {
  Pending = "PENDING",
  Replacing = "REPLACING",
  Applied = "APPLIED",
  Conflict = "CONFLICT",
  Expired = "EXPIRED",
}

export type JwtKeyAction = "rotate" | "revoke";

export interface JwtKeyInfo {
  kid: string;
  status: JwtKeyStatus;
  expiresAt: string | null;
  retireAfter: string | null;
}

export interface JwtKeyOperation {
  mode?: JwtKeyMode;
  requestId: string;
  action: JwtKeyAction;
  kid: string;
  targetKid: string | null;
  status: JwtOperationStatus;
  requestedAt: string;
  expiresAt: string;
}

export interface JwtKeyInventory {
  managed: boolean;
  mode?: JwtKeyMode;
  keys: JwtKeyInfo[];
  operations: JwtKeyOperation[];
}

export interface JwtKeyCommand {
  requestId: string;
  kid: string;
  reason: string;
  mode?: JwtKeyMode.Direct;
  expectedStatus?: JwtKeyStatus;
  confirmation?: "确认轮换" | "确认吊销";
}

export interface JwtKeyIntent {
  mode: JwtKeyMode;
  key: JwtKeyInfo;
  action: JwtKeyAction;
}
