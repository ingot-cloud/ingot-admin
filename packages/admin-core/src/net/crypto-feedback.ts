import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { isCancel } from "axios";
import { ApiError, isApiError, type R } from "@ingot/http-client";
import { CryptoErrorCode } from "@ingot/shared/crypto";

const LOGIN_MESSAGE = "登录未完成，请重新登录。如果仍然失败，请刷新页面后再试。";
const REQUEST_MESSAGE = "暂时无法完成操作，请重试。如果仍然失败，请刷新页面后再试。";
// 时间偏差与重复请求沿用原提示和结果确认流程。
const protocolErrors = new Set<string>(
  Object.values(CryptoErrorCode).filter(
    (code) => code !== CryptoErrorCode.ReplayTsExpired && code !== CryptoErrorCode.ReplayNonceDup,
  ),
);

const messageFor = (config: InternalAxiosRequestConfig): string =>
  config.crypto?.refreshPublicKey ? LOGIN_MESSAGE : REQUEST_MESSAGE;

/** 发送前失败已有确定结果，避免将其误判成登录结果未知并发起恢复查询。 */
export function preparationFailure(config: InternalAxiosRequestConfig, error: unknown): never {
  if (isCancel(error) || (isApiError(error) && error.cancelled)) throw error;
  throw new ApiError({ kind: "business", message: messageFor(config), config });
}

/** 保留协议码及 HTTP 状态，避免在界面展示底层加密错误。 */
export function friendlyCryptoResponse(response: AxiosResponse<R>): AxiosResponse<R> {
  if (response.config.crypto && protocolErrors.has(response.data?.code)) {
    response.data = { ...response.data, message: messageFor(response.config) };
  }
  return response;
}
