import "server-only";

const SITE = "TURNSTILE_CHAT_SITE_KEY";
const SECRET = "TURNSTILE_CHAT_SECRET";

/**
 * `off`: no check. `collect`: the composer sends tokens, the server ignores them. `enforce`: posts need a valid
 * token. `broken`: a secret is set but the pair is unusable, so posts are refused. `invalid` holds variable names only.
 */
export type ChatCheckConfig = { invalid: string[] } & (
  | { mode: "off" }
  | { mode: "broken" }
  | { mode: "collect"; siteKey: string }
  | { mode: "enforce"; siteKey: string; secret: string; testSecret: boolean }
);

const SITE_RE = /^[0-9A-Za-z_-]{10,128}$/;
const SECRET_RE = /^[0-9A-Za-z_-]{20,128}$/;
/** Cloudflare's published test site keys and secrets; a test secret accepts the dummy token from anyone. */
const TEST_KEY_RE = /^[123]x0{19,}[A-Z]{2}$/;

/** Pure; an empty string counts as unset. A test key is malformed in production. */
export function loadChatCheckConfig(env: Record<string, string | undefined>): ChatCheckConfig {
  const production = env.NODE_ENV === "production";
  const ok = (v: string, re: RegExp) => re.test(v) && !(production && TEST_KEY_RE.test(v));
  const siteKey = env[SITE] || "";
  const secret = env[SECRET] || "";
  const siteOk = siteKey !== "" && ok(siteKey, SITE_RE);
  const secretOk = secret !== "" && ok(secret, SECRET_RE);
  const invalid = [
    ...(!siteOk && (siteKey || secret) ? [SITE] : []),
    ...(secret && !secretOk ? [SECRET] : []),
  ];
  if (secret) {
    return siteOk && secretOk
      ? { mode: "enforce", siteKey, secret, testSecret: TEST_KEY_RE.test(secret), invalid }
      : { mode: "broken", invalid };
  }
  return siteOk ? { mode: "collect", siteKey, invalid } : { mode: "off", invalid };
}

declare global {
  var __simapChatCheckConfigLogged: boolean | undefined;
}

/** Lazy: reads env per call, so `next build` needs no env. A bad config is logged once per process (names only). */
export function getChatCheckConfig(): ChatCheckConfig {
  const config = loadChatCheckConfig(process.env);
  if (config.invalid.length > 0 && !globalThis.__simapChatCheckConfigLogged) {
    globalThis.__simapChatCheckConfigLogged = true;
    console.error(
      JSON.stringify({ event: "chat_check", code: "config_invalid", vars: config.invalid }),
    );
  }
  return config;
}
