import { request, type R } from "@ingot/admin-core";
import type { AuthorizationDomain } from "../models/iam/constants";
export interface AuditCapabilities {
  mode: "OFF" | "LOCAL" | "CENTRAL";
  enabled: boolean;
  sources: ("IAM" | "FILE")[];
  supportsAllSources: boolean;
}
export function AuditCapabilitiesAPI(
  domain: AuthorizationDomain,
  signal: AbortSignal,
): Promise<R<AuditCapabilities>> {
  return request.get<AuditCapabilities>(
    "/api/bff/v1/audits/capabilities",
    { domain },
    { signal, feedback: "silent" },
  );
}
