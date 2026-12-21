/** 强制改密期间唯一可读的当前身份状态。 */
export interface PasswordChangeState {
  context: AuthorizationContext;
  mustChangePassword: boolean;
}

export type AuthorizationDomain = "PLATFORM" | "TENANT";

export type IamMenuKind = "DIRECTORY" | "PAGE";

export interface AuthorizationContext {
  domain: AuthorizationDomain;
  tenantId?: string | null;
  accountId: string;
  memberId: string;
}

export interface CurrentProfile {
  memberId: string;
  displayName: string;
  avatar?: import("@/files/reference").BusinessImage;
}

export interface IamApplicationSummary {
  id: string;
  code: string;
  name: string;
  icon?: import("@/files/reference").BusinessImage;
  sortOrder: number;
}

export interface IamMenuNode {
  hidden?: boolean;
  isCache?: boolean;
  props?: boolean;
  id: string;
  applicationId: string;
  name: string;
  kind: IamMenuKind;
  path?: string;
  viewPath?: string;
  routeName?: string;
  icon?: string;
  sortOrder: number;
  children: IamMenuNode[];
}

export interface IamBootstrap {
  tenantOwner: boolean;
  context: AuthorizationContext;
  profile: CurrentProfile;
  applications: IamApplicationSummary[];
  menus: IamMenuNode[];
  actionCodes: string[];
  version: string;
  expiresAt: string;
}

export interface CurrentCapabilities {
  actionCodes: string[];
  version: string;
  expiresAt: string;
}

export interface AccountSelfProfile {
  accountId: string;
  username: string;
  phone?: string;
  email?: string;
  mustChangePassword: boolean;
  member: CurrentProfile;
  version: string;
}

export interface AccountSelfProfileInput {
  expectedVersion: string;
  phone?: string;
  email?: string;
}

export interface CurrentPasswordInput {
  oldPassword?: string;
  newPassword: string;
  confirmPassword: string;
}
