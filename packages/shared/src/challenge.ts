export const CHALLENGE_REQUIRED_CODE = "CHALLENGE_REQUIRED";
export const MAX_CHALLENGE_RETRIES = 2;

export interface ChallengeRequiredData {
  vcType: string;
  checkPath: string;
  scope: string;
  scopeParam: string;
  passTokenParam: string;
}

interface ChallengeErrorBody {
  code?: string;
  msg?: string;
  message?: string;
  data?: Partial<ChallengeRequiredData>;
}

type Solver = (data: ChallengeRequiredData, signal: AbortSignal) => Promise<string>;
interface ChallengeWait {
  identity?: string;
  signal?: AbortSignal;
}
interface SharedChallenge {
  controller: AbortController;
  token: Promise<string>;
  waiters: number;
}

let challengeSolver: Solver | undefined;
const challenges = new Map<string, SharedChallenge>();
let challengeQueue: Promise<void> = Promise.resolve();

export function cancelGatewayChallenges(): void {
  for (const challenge of challenges.values()) challenge.controller.abort();
  challenges.clear();
}

export function bindChallengeSolver(solver: Solver): void {
  if (challengeSolver !== solver) cancelGatewayChallenges();
  challengeSolver = solver;
}

export function unbindChallengeSolver(solver: Solver): void {
  if (challengeSolver === solver) {
    challengeSolver = undefined;
    cancelGatewayChallenges();
  }
}

export function parseChallengeRequired(
  status?: number,
  body?: unknown,
): ChallengeRequiredData | null {
  if (status !== 412 || !body || typeof body !== "object") {
    return null;
  }
  const payload = body as ChallengeErrorBody;
  if (payload.code !== CHALLENGE_REQUIRED_CODE) {
    return null;
  }
  const data = payload.data;
  if (!data) {
    return null;
  }
  const { vcType, checkPath, scope, scopeParam, passTokenParam } = data;
  if (!vcType || !checkPath || !scope || !scopeParam || !passTokenParam) {
    return null;
  }
  return { vcType, checkPath, scope, scopeParam, passTokenParam };
}

export function isCaptchaRequestUrl(url?: string): boolean {
  if (!url) {
    return false;
  }
  const path = url.split("?")[0];
  return /\/vc(?:\/|$)/.test(path);
}

export function toFrontendCaptchaPath(gatewayPath: string): string {
  const path = gatewayPath.startsWith("/") ? gatewayPath : `/${gatewayPath}`;
  if (path.startsWith("/api/")) {
    return path;
  }
  return `/api${path}`;
}

export function buildCaptchaGetPath(vcType: string): string {
  return toFrontendCaptchaPath(`/vc/${vcType}`);
}

export function buildCaptchaCheckPath(checkPath: string): string {
  return toFrontendCaptchaPath(checkPath);
}

export function buildChallengeHeaders(
  data: ChallengeRequiredData,
  passToken: string,
): Record<string, string> {
  return {
    [data.passTokenParam]: passToken,
    [data.scopeParam]: data.scope,
  };
}

export function readPassToken(
  payload: Record<string, unknown> | undefined,
  passTokenParam: string,
): string | undefined {
  if (!payload) {
    return undefined;
  }
  const value = payload[passTokenParam];
  return typeof value === "string" && value ? value : undefined;
}

export function nextChallengeRetryCount(current?: number): number {
  return (current ?? 0) + 1;
}

export function isChallengeRetryExceeded(count: number, max = MAX_CHALLENGE_RETRIES): boolean {
  return count > max;
}

/** 独立结束一个等待者。队列撤销时，即使 UI 迟到也不交付令牌。 */
function untilCancelled(promise: Promise<string>, signal?: AbortSignal): Promise<string> {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new Error("安全验证已取消"));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function obtainChallengePassToken(
  data: ChallengeRequiredData,
  wait: ChallengeWait = {},
): Promise<string> {
  wait.signal?.throwIfAborted();
  const solver = challengeSolver;
  if (!solver) throw new Error("安全验证组件未就绪");
  const key = JSON.stringify([
    wait.identity,
    data.scope,
    data.vcType,
    data.checkPath,
    data.scopeParam,
    data.passTokenParam,
  ]);
  let current = challenges.get(key);
  if (!current) {
    const controller = new AbortController();
    const { signal } = controller;
    const token = challengeQueue.then(() => {
      signal.throwIfAborted();
      return untilCancelled(solver(data, signal), signal);
    });
    current = { controller, token, waiters: 0 };
    challenges.set(key, current);
    const release = () => {
      if (challenges.get(key)?.controller === controller) challenges.delete(key);
    };
    // 串行显示弹窗。排队时撤销仍须保留前序，避免后续弹窗重叠。
    challengeQueue = token.then(release, release);
  }
  current.waiters++;
  try {
    const token = await untilCancelled(
      untilCancelled(current.token, current.controller.signal),
      wait.signal,
    );
    current.controller.signal.throwIfAborted();
    wait.signal?.throwIfAborted();
    return token;
  } finally {
    current.waiters--;
    if (!current.waiters && challenges.get(key) === current) {
      challenges.delete(key);
      current.controller.abort();
    }
  }
}

export async function runGatewayChallenge<T>(input: {
  status?: number;
  body?: unknown;
  url?: string;
  skip?: boolean;
  retryCount?: number;
  wait?: ChallengeWait;
  retry: (headers: Record<string, string>, nextCount: number) => Promise<T>;
}): Promise<T | undefined> {
  if (input.skip || isCaptchaRequestUrl(input.url)) {
    return undefined;
  }
  const data = parseChallengeRequired(input.status, input.body);
  if (!data) {
    return undefined;
  }
  const nextCount = nextChallengeRetryCount(input.retryCount);
  if (isChallengeRetryExceeded(nextCount)) {
    throw new Error("安全验证次数过多");
  }
  const token = await obtainChallengePassToken(data, input.wait);
  input.wait?.signal?.throwIfAborted();
  return input.retry(buildChallengeHeaders(data, token), nextCount);
}
