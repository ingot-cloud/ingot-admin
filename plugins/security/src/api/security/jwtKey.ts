import { request, type R, type RequestOptions } from "@ingot/admin-core";
import type {
  JwtKeyAction,
  JwtKeyCommand,
  JwtKeyInventory,
  JwtKeyOperation,
} from "@/models/jwtKey";

const PATH = "/api/auth/platform/jwt-keys";

export function JwtKeyInventoryAPI(options?: RequestOptions): Promise<R<JwtKeyInventory>> {
  return request.get<JwtKeyInventory>(PATH, undefined, options);
}

export function JwtKeyOperationAPI(
  requestId: string,
  options?: RequestOptions,
): Promise<R<JwtKeyOperation>> {
  return request.get<JwtKeyOperation>(
    `${PATH}/operations/${encodeURIComponent(requestId)}`,
    undefined,
    options,
  );
}

export function SubmitJwtKeyAPI(
  action: JwtKeyAction,
  command: JwtKeyCommand,
  options?: RequestOptions,
): Promise<R<JwtKeyOperation>> {
  return request.post<JwtKeyOperation>(`${PATH}/${action}`, command, options);
}
