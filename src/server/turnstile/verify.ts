import "server-only";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 5000;
export const CHAT_CHECK_ACTION = "chat-post";
/** Error codes that blame the token. Any other (a refused secret, internal-error) is not the member's fault. */
const TOKEN_ERRORS = new Set([
  "missing-input-response",
  "invalid-input-response",
  "timeout-or-duplicate",
]);

const SECRET_ERRORS = new Set(["missing-input-secret", "invalid-input-secret"]);

export type VerifyResult = "ok" | "failed" | "unavailable";

/**
 * One siteverify call, never retried. Test-secret answers carry no action and a placeholder hostname, so both checks
 * are skipped then, outside production only. Logs no secret and no token.
 */
export async function verifyChatToken({
  secret,
  testSecret,
  token,
  production,
}: {
  secret: string;
  testSecret: boolean;
  token: string;
  production: boolean;
}): Promise<VerifyResult> {
  const unavailable = (code: string): VerifyResult => {
    console.error(JSON.stringify({ event: "chat_check", code }));
    return "unavailable";
  };
  let status: number;
  let body: { success?: unknown; action?: unknown; hostname?: unknown; "error-codes"?: unknown };
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = res.status;
    body = (await res.json()) ?? {};
  } catch {
    return unavailable("request_failed");
  }
  if (status >= 500) return unavailable("server_error");
  if (body.success !== true) {
    const codes = body["error-codes"];
    const list: unknown[] = Array.isArray(codes) ? codes : [];
    if (list.length > 0 && list.every((c) => TOKEN_ERRORS.has(c as string))) return "failed";
    return unavailable(
      list.some((c) => SECRET_ERRORS.has(c as string)) ? "secret_refused" : "refused",
    );
  }
  if (status !== 200) return unavailable("server_error");
  if (testSecret && !production) return "ok";
  const hosts = ["simap.mmlabs.online", ...(production ? [] : ["localhost", "127.0.0.1"])];
  return body.action === CHAT_CHECK_ACTION && hosts.includes(body.hostname as string)
    ? "ok"
    : "failed";
}
