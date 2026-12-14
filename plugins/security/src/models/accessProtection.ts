export interface HoneypotEvent {
  eventId: string;
  occurredAt: string;
  receivedAt: string;
  appId?: "platform-admin" | "tenant-admin" | null;
  clientIp?: string | null;
  method?: "GET" | "HEAD" | "POST" | null;
  path?: string | null;
}

export interface HoneypotCursor {
  cursorReceivedAt: string;
  cursorId: string;
}

export interface HoneypotEventPage {
  items: HoneypotEvent[];
  hasMore: boolean;
  nextCursorReceivedAt?: string | null;
  nextCursorId?: string | null;
}

export interface GatewayEndpointPattern {
  path?: string;
  method?: string;
}

export interface GatewayEndpointGroup {
  id?: number;
  code?: string;
  name?: string;
  patternList?: Array<GatewayEndpointPattern>;
  enabled?: boolean;
  remark?: string;
}

export interface GatewayRateLimitRule {
  id?: number;
  code?: string;
  groupCode?: string;
  patternList?: Array<GatewayEndpointPattern>;
  dimension?: string;
  qps?: number;
  burst?: number;
  intervalSec?: number;
  controlBehavior?: string;
  enabled?: boolean;
  priority?: number;
  remark?: string;
}

export interface GatewayIpList {
  id?: number;
  listType?: string;
  keyType?: string;
  keyValue?: string;
  reason?: string;
  source?: string;
  effectiveAt?: string;
  expiresAt?: string;
  enabled?: boolean;
}

export interface ViolationEscalationConfig {
  id?: number;
  windowSec?: number;
  blockThreshold?: number;
  tempBlockTtlSec?: number;
  enabled?: boolean;
}

export interface LoginFailureProtectionPolicyVO {
  id?: number;
  dimension?: string;
  enabled?: boolean;
  maxAttempts?: number;
  windowMinutes?: number;
  blockTtlSec?: number;
  blockKeyType?: string;
  remark?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GatewayBlacklistEvent {
  id?: number;
  keyType?: string;
  keyValue?: string;
  reason?: string;
  blockedAt?: string;
  expiresAt?: string;
  source?: string;
}

export interface GatewayChallengePolicy {
  id?: string;
  code?: string;
  groupCode?: string;
  patternList?: Array<GatewayEndpointPattern>;
  trigger?: string;
  challengeType?: string;
  scope?: string;
  passTokenTtlSec?: number;
  passTokenRemaining?: number;
  enabled?: boolean;
  priority?: number;
  remark?: string;
  challengeFailureLimit?: number;
  blockTtlSec?: number;
  createdAt?: string;
  updatedAt?: string;
}
