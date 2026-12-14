import { request, type RequestOptions } from "@ingot/admin-core";
import type {
  R,
  GatewayEndpointGroup,
  GatewayRateLimitRule,
  GatewayIpList,
  ViolationEscalationConfig,
  GatewayBlacklistEvent,
  HoneypotCursor,
  HoneypotEventPage,
  GatewayChallengePolicy,
} from "@/models";

const PATH = "/api/security/platform/security/policy";

export function GetEndpointGroupsAPI(
  options?: RequestOptions,
): Promise<R<Array<GatewayEndpointGroup>>> {
  return request.get<Array<GatewayEndpointGroup>>(`${PATH}/groups`, undefined, options);
}

export function CreateEndpointGroupAPI(
  group: GatewayEndpointGroup,
): Promise<R<void>> {
  return request.post<void>(`${PATH}/groups`, group);
}

export function UpdateEndpointGroupAPI(
  group: GatewayEndpointGroup,
): Promise<R<void>> {
  return request.put<void>(`${PATH}/groups`, group);
}

export function DeleteEndpointGroupAPI(id: number): Promise<R<void>> {
  return request.delete<void>(`${PATH}/groups/${id}`);
}

export function GetRateLimitRulesAPI(
  options?: RequestOptions,
): Promise<R<Array<GatewayRateLimitRule>>> {
  return request.get<Array<GatewayRateLimitRule>>(`${PATH}/rules`, undefined, options);
}

export function CreateRateLimitRuleAPI(rule: GatewayRateLimitRule): Promise<R<void>> {
  return request.post<void>(`${PATH}/rules`, rule);
}

export function UpdateRateLimitRuleAPI(rule: GatewayRateLimitRule): Promise<R<void>> {
  return request.put<void>(`${PATH}/rules`, rule);
}

export function DeleteRateLimitRuleAPI(id: number): Promise<R<void>> {
  return request.delete<void>(`${PATH}/rules/${id}`);
}

export function GetIpListAPI(options?: RequestOptions): Promise<R<Array<GatewayIpList>>> {
  return request.get<Array<GatewayIpList>>(`${PATH}/ip-list`, undefined, options);
}

export function CreateIpListAPI(item: GatewayIpList): Promise<R<void>> {
  return request.post<void>(`${PATH}/ip-list`, item);
}

export function UpdateIpListAPI(item: GatewayIpList): Promise<R<void>> {
  return request.put<void>(`${PATH}/ip-list`, item);
}

export function DeleteIpListAPI(id: number): Promise<R<void>> {
  return request.delete<void>(`${PATH}/ip-list/${id}`);
}

export function GetViolationEscalationAPI(
  options?: RequestOptions,
): Promise<R<ViolationEscalationConfig>> {
  return request.get<ViolationEscalationConfig>(`${PATH}/violation-escalation`, undefined, options);
}

export function UpdateViolationEscalationAPI(
  config: ViolationEscalationConfig,
): Promise<R<void>> {
  return request.put<void>(`${PATH}/violation-escalation`, config);
}

export function GetHoneypotEventsAPI(
  cursor?: HoneypotCursor,
  options?: RequestOptions,
): Promise<R<HoneypotEventPage>> {
  return request.get<HoneypotEventPage>(`${PATH}/honeypot-events`, cursor, options);
}

export function GetBlockEventsAPI(
  limit = 100,
  options?: RequestOptions,
): Promise<R<Array<GatewayBlacklistEvent>>> {
  return request.get<Array<GatewayBlacklistEvent>>(`${PATH}/events`, { params: { limit } }, options);
}

export function BroadcastPolicyInvalidationAPI(): Promise<R<void>> {
  return request.post<void>(`${PATH}/broadcast-invalidation`);
}

export function GetChallengePoliciesAPI(
  options?: RequestOptions,
): Promise<R<Array<GatewayChallengePolicy>>> {
  return request.get<Array<GatewayChallengePolicy>>(`${PATH}/challenges`, undefined, options);
}

export function CreateChallengePolicyAPI(
  policy: GatewayChallengePolicy,
): Promise<R<void>> {
  return request.post<void>(`${PATH}/challenges`, policy);
}

export function UpdateChallengePolicyAPI(
  policy: GatewayChallengePolicy,
): Promise<R<void>> {
  return request.put<void>(`${PATH}/challenges`, policy);
}

export function DeleteChallengePolicyAPI(id: string): Promise<R<void>> {
  return request.delete<void>(`${PATH}/challenges/${id}`);
}
