// Ensure this file is parsed as a module regardless of dependencies.
export {};

import type { CryptoOption, EnvelopeContext } from "@ingot/shared/crypto";

declare module "axios" {
  interface AxiosRequestConfig {
    /** 入口挑战必须仍属于原页面、身份及总预算。回调仅在内存保存。 */
    __fileIntent?: { page: string; deadline: number; version?: string };
    __fileRetryCheck?: () => Promise<void>;
    __fileAttempt?: (challenge: boolean) => void;
    /** 内部：请求发起时的身份纪元；旧身份响应不得触发当前身份退出或回填。 */
    __ingotIdentityEpoch?: number;
    /** 请求创建时固定的会话版本，重试不能改绑到新组织。 */
    __ingotContextVersion?: string;
    /** 内部：创建时业务已暂停；恢复后也不得发送该请求。 */
    __ingotIdentityPaused?: boolean;
    /** 内部：仅框架只读bootstrap/改密状态请求可在身份暂停期间执行。 */
    __ingotIdentityBootstrap?: boolean;

    /**
     * 是否为刷新token后的请求重试
     */
    refreshTokenAndRetry?: boolean;

    /**
     * 公共请求，不携带token
     */
    permit?: boolean;

    /**
     * 请求头忽略传递 tenant
     */
    ignoreTenant?: boolean;

    /**
     * 传输加密 h2。只要出现，请求和响应都整体加密。
     * refreshKeyset 为真时，加密前强制刷新清单。
     */
    crypto?: CryptoOption;

    /**
     * 内部：本次请求的信封上下文，用于解密响应
     */
    __cryptoCtx?: EnvelopeContext;

    /**
     * 内部：业务明文 UTF-8。挑战或 GET 重发时用来生成新的密文，不会直接发送。
     */
    __cryptoPlaintext?: Uint8Array;

    /**
     * 内部：GET 是否已经因 kid 不被接受重发过
     */
    __cryptoRetried?: boolean;

    /**
     * 跳过网关 412 挑战拦截（验证码拉码/验码自身使用）
     */
    skipChallenge?: boolean;

    /**
     * 内部：网关挑战重试次数
     */
    __challengeRetryCount?: number;
  }
}
