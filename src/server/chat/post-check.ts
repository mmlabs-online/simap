import "server-only";
import { createHash } from "node:crypto";
import { CHAT_CHECK_HEADER } from "@/lib/chat/post-token";
import { getChatCheckConfig } from "@/server/turnstile/config";
import { verifyChatToken } from "@/server/turnstile/verify";

const WINDOW_MS = 60_000;
/** Longer than the 300 s a token lives, so a claim outlasts the token. */
const CLAIM_MS = 330_000;
const MAX_CHECKS = 30;
const MAX_TOKEN = 2048;
const TOKEN_RE = /^[\x20-\x7e]+$/;

export type CheckRefusal =
  | { status: 422; code: "chat_check_required" | "chat_check_failed" }
  | { status: 429; code: "too_many_messages"; retryAfterS: number }
  | { status: 503; code: "chat_check_unavailable" };

/**
 * Checks per member per minute, keyed `org:sub`: bounds the outbound calls a flood of bad tokens can cause. Also the
 * tokens already sent for a check, as SHA-256, shared by all members and orgs: Cloudflare can accept a repeat that
 * follows closely. In memory (single instance), so a restart clears it; the limit above bounds its size.
 */
export function createCheckLimiter(now: () => number) {
  const hist = new Map<string, number[]>();
  const recent = (key: string, t: number) => (hist.get(key) ?? []).filter((x) => t - x < WINDOW_MS);
  const claims = new Map<string, number>();
  const claimed = (at: number | undefined, t: number) => at !== undefined && t - at < CLAIM_MS;
  return {
    /** 0 = allowed (and counted); otherwise the seconds to wait. */
    take(org: string, sub: string): number {
      const t = now();
      const key = `${org}:${sub}`;
      const list = recent(key, t);
      if (list.length >= MAX_CHECKS)
        return Math.max(1, Math.ceil((list[0]! + WINDOW_MS - t) / 1000));
      list.push(t);
      hist.set(key, list);
      return 0;
    },
    /** False = this token was claimed before. Synchronous, so two requests can't both claim one. Never released. */
    claim(token: string): boolean {
      const t = now();
      const hash = createHash("sha256").update(token).digest("base64");
      if (claimed(claims.get(hash), t)) return false;
      claims.set(hash, t);
      return true;
    },
    claimCount: () => claims.size,
    prune(): void {
      const t = now();
      for (const [hash, at] of [...claims]) if (!claimed(at, t)) claims.delete(hash);
      for (const key of [...hist.keys()]) if (recent(key, t).length === 0) hist.delete(key);
    },
  };
}

declare global {
  var __simapChatCheckLimiter: ReturnType<typeof createCheckLimiter> | undefined;
}

function limiter() {
  if (!globalThis.__simapChatCheckLimiter) {
    const l = createCheckLimiter(() => Date.now());
    setInterval(() => l.prune(), WINDOW_MS).unref();
    globalThis.__simapChatCheckLimiter = l;
  }
  return globalThis.__simapChatCheckLimiter;
}

/** The security check of one chat post (D272). Null = go on. Call it before the transaction, never inside. */
export async function checkChatPost(
  req: Request,
  orgId: string,
  sub: string,
): Promise<CheckRefusal | null> {
  const config = getChatCheckConfig();
  if (config.mode === "off" || config.mode === "collect") return null;
  if (config.mode === "broken") return { status: 503, code: "chat_check_unavailable" };
  const token = req.headers.get(CHAT_CHECK_HEADER) ?? "";
  if (token.length > MAX_TOKEN || !TOKEN_RE.test(token)) {
    return { status: 422, code: "chat_check_required" };
  }
  const retryAfterS = limiter().take(orgId, sub);
  if (retryAfterS > 0) return { status: 429, code: "too_many_messages", retryAfterS };
  // Claim before the await. Test keys (never in production) give every post the same dummy token.
  if (!config.testSecret && !limiter().claim(token)) {
    return { status: 422, code: "chat_check_failed" };
  }
  const result = await verifyChatToken({
    secret: config.secret,
    testSecret: config.testSecret,
    token,
    production: process.env.NODE_ENV === "production",
  });
  if (result === "ok") return null;
  return result === "failed"
    ? { status: 422, code: "chat_check_failed" }
    : { status: 503, code: "chat_check_unavailable" };
}
