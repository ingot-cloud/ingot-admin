import type { CommonStatus, SocialTypeEnums } from "./enums";

export interface SysSocialDetails {
  id?: string;
  appId?: string;
  secretConfigured?: boolean;
  redirectUrl?: string;
  name?: string;
  type?: SocialTypeEnums;
  status?: CommonStatus;
  createdAt?: string;
  updatedAt?: string;
}

/** 密钥只用于创建或主动替换，永不从列表回填。 */
export interface SocialConfigWrite extends Omit<SysSocialDetails, "secretConfigured"> {
  appSecret?: string;
}
