import digest from "crypto";

// 受信站点由生成器绑定。Cookie 只判断有无，不进入摘要、日志或共享区。
function client(r) {
  if (r.variables.server_protocol !== "HTTP/1.1") return "";
  const site = r.variables.http_host;
  const app = r.variables.fc_site_app;
  const name = app === "tenant" ? "__Host-IN_TENANT_SESSION" : "__Host-IN_PLATFORM_SESSION";
  const cookies = r.headersIn.Cookie || "";
  const session = app !== "unknown" && cookies.split(";").some(v => {
    const item = v.trim();
    return item.indexOf(name + "=") === 0 && item.length > name.length + 1;
  });
  const device = r.headersIn["In-Ca-Sig"] || "";
  const ua = r.headersIn["User-Agent"] || "";
  const group = session && /^[a-f0-9]{64}$/.test(device) ? ["device", device] :
    ua.length > 0 && ua.length <= 1024 ? ["ipua", ua] : ["unknown"];
  const keys = ngx.shared.fc_keys;
  // 随机密钥只在该准入点的 worker 之间共享。重载期间沿用同一共享区。
  if (!keys.has("group")) keys.add("group", crypto.getRandomValues(new Uint8Array(32)).join("."));
  const key = keys.get("group");
  if (!key) return "unknown";
  return digest.createHmac("sha256", key)
    .update(JSON.stringify([site, app, r.variables.remote_addr, group])).digest("hex");
}

// njs access 阶段没有读取 PUT 正文。只把无正文子请求交给独立控制端口。
const protectedHeaders = /^(host|authorization|origin|tenant|user-agent|range|content-length|content-type|in-bff-context-version|in-ca-sig|in-file-sha256|if-match|idempotency-key|in-vc-pass-token|in-vc-scope)$/i;
const errors = {
  400: ["InvalidArgument"],
  401: ["IdentityInvalid"],
  403: ["ActionDenied", "PasswordChangeRequired", "ACCOUNT_LOCKED", "FORBIDDEN_BLOCKED"],
  404: ["ObjectNotFound"],
  409: ["BFF_CONTEXT_CHANGED", "FileStateConflict", "IdempotencyConflict"],
  410: ["UploadExpired"],
  412: ["CHALLENGE_REQUIRED"],
  413: ["FileLimitExceeded"],
  429: ["FileThrottled"],
  503: ["AuthorizationUnavailable", "FileUnavailable"],
};

function validRequest(r) {
  const seen = {};
  const raw = r.rawHeadersIn;
  for (let i = 0; i < raw.length; i++) {
    const pair = raw[i];
    const key = pair[0].toLowerCase();
    if (protectedHeaders.test(key) && seen[key]) return false;
    seen[key] = true;
  }
  return !seen["transfer-encoding"] && !/%|\/\/|\\|\/\.{1,2}(\/|$)/.test(r.variables.request_uri.split("?")[0]);
}

function fail(r, status, code, data) {
  r.headersOut["Content-Type"] = "application/json";
  r.return(status, JSON.stringify({ code, message: "文件请求未完成", data }));
}

function control(r) {
  if (!validRequest(r)) return fail(r, 400, "InvalidArgument");
  r.decline();
}

function values(reply, name) {
  return reply.rawHeadersOut.filter(pair => pair[0].toLowerCase() === name).map(pair => pair[1]);
}

function validChallenge(d) {
  return d && Object.keys(d).length === 5 && d.vcType === "image" &&
    d.checkPath === "/vc/image/check" && d.scopeParam === "In-Vc-Scope" &&
    d.passTokenParam === "In-Vc-Pass-Token" && typeof d.scope === "string" &&
    /^[A-Za-z0-9_.:-]{1,128}$/.test(d.scope);
}

async function authorize(r) {
  const unavailable = () => fail(r, 503, "FileUnavailable");
  if (!validRequest(r) || !/^[1-9][0-9]{0,7}$/.test(r.variables.fc_length))
    return fail(r, 400, "InvalidArgument");
  try {
    const reply = await r.subrequest("/_ingot_file/authorize", { method: "POST", body: "" });
    const permits = values(reply, "x-fc-permit");
    const markers = values(reply, "x-fc-error");
    const challenges = values(reply, "x-fc-challenge");
    if (values(reply, "location").length || values(reply, "x-accel-redirect").length ||
        values(reply, "set-cookie").length) return unavailable();
    if (reply.status === 200) {
      if (reply.responseBuffer.length || markers.length || challenges.length || permits.length !== 1 ||
          !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(permits[0]))
        return unavailable();
      r.variables.fc_permit = permits[0];
      r.decline();
      return;
    }
    if (permits.length || !errors[reply.status] || reply.responseBuffer.length > 8192 ||
        !/^application\/json(;|$)/i.test(reply.headersOut["Content-Type"])) return unavailable();
    const body = JSON.parse(reply.responseText);
    if (errors[reply.status].indexOf(body.code) < 0 || markers.length > 1 ||
        (markers.length && markers[0] !== body.code)) return unavailable();
    if (reply.status === 412) {
      if (challenges.length !== 1 || challenges[0] !== "pre-execution" ||
          markers.length !== 1 || !validChallenge(body.data)) return unavailable();
      r.headersOut["X-FC-Challenge"] = "pre-execution";
      return fail(r, 412, body.code, body.data);
    }
    if (challenges.length) return unavailable();
    if (reply.status === 429) {
      const retry = values(reply, "retry-after");
      if (retry.length !== 1 || !/^[1-9][0-9]{0,3}$/.test(retry[0])) return unavailable();
      r.headersOut["Retry-After"] = retry[0];
    }
    return fail(r, reply.status, body.code);
  } catch (_) {
    return unavailable();
  }
}

export default { client, control, authorize };
