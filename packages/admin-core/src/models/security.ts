export interface TenantItem {
  id?: string;
  name?: string;
  avatar?: import("@/files/reference").BusinessImage;
  main?: string;
}

export interface PreAuthorizeResult {
  allows?: Array<TenantItem>;
  code?: string;
}

export interface User {
  email?: string;
  phone?: string;
  nickname?: string;
  avatar?: import("@/files/reference").BusinessImage;
}

export interface UserInfo {
  user?: User;
  roles: Array<string>;
  allows: Array<TenantItem>;
  mustChangePwd: boolean;
  credentialStatus?: string | null;
  daysLeft?: number;
  graceRemaining?: number;
  memberId?: string;
  accountId?: string;
  domain?: string;
  tenantId?: string | null;
}

export interface UserEffectivePermissionVO {
  permissions: Array<string>;
  version?: number;
  generatedAt?: string;
  expiresAt?: string;
}

export interface UserPasswordDTO {
  password?: string;
  newPassword?: string;
}
