/**
 * 验证码拉码 / 验码。URL 与 Header 名由 412 data 动态传入，禁止写死。
 */

import request from "@/net";

export function reqGet(url: string, data: Record<string, unknown>, signal?: AbortSignal) {
  return request.get<Record<string, unknown>>(url, data, {
    signal,
    skipChallenge: true,
    permit: true,
  });
}

export function reqCheck(
  url: string,
  data: Record<string, unknown>,
  headers?: Record<string, string>,
  signal?: AbortSignal,
) {
  return request.post<Record<string, unknown>>(url, null, {
    params: data,
    headers,
    signal,
    skipChallenge: true,
    permit: true,
    feedback: "silent",
  });
}
