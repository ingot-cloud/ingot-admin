import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { isCancel } from "axios";
import { ApiError, isApiError, type R } from "@ingot/http-client";
import { CryptoErrorCode, RESULT_UNKNOWN_CODE } from "@ingot/shared/crypto";

const LOGIN_MESSAGE = "登录未完成，请重新登录。如果仍然失败，请刷新页面后再试。";
const REQUEST_MESSAGE = "暂时无法完成操作，请重试。如果仍然失败，请刷新页面后再试。";
export const RESULT_UNKNOWN_MESSAGE = "结果未知。请先确认是否已经生效，再决定要不要重新操作。";

const protocolErrors = new Set<string>(
  Object.values(CryptoErrorCode).filter(
    (code) => code !== CryptoErrorCode.ReplayTsExpired && code !== CryptoErrorCode.ReplayNonceDup,
  ),
);

const messageFor = (config: InternalAxiosRequestConfig): string =>
  config.crypto?.refreshKeyset ? LOGIN_MESSAGE : REQUEST_MESSAGE;

/** 发送前失败。请求没有发出，结果是确定的，不当成结果未知。 */
export function preparationFailure(config: InternalAxiosRequestConfig, error: unknown): never {
  if (isCancel(error) || (isApiError(error) && error.cancelled)) throw error;
  throw new ApiError({ kind: "business", message: messageFor(config), config });
}

/** 认证前的明文和标签失败。不保留服务端业务字段，也不把返回码当成成功。 */
export function markResultUnknown(response: AxiosResponse<R>): AxiosResponse<R> {
  response.data = {
    code: RESULT_UNKNOWN_CODE,
    message: RESULT_UNKNOWN_MESSAGE,
    data: undefined,
  } as R;
  return response;
}

/** 解密成功后的协议错误只替换技术文案，业务码仍然留给页面。 */
export function friendlyCryptoResponse(response: AxiosResponse<R>): AxiosResponse<R> {
  if (response.config.crypto && protocolErrors.has(response.data?.code)) {
    response.data = { ...response.data, message: messageFor(response.config) };
  }
  return response;
}
