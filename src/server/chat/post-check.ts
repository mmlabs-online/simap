import "server-only";
import { CHAT_CHECK_HEADER } from "@/lib/chat/post-token";
import { getChatCheckConfig } from "@/server/turnstile/config";
import { verifyChatToken } from "@/server/turnstile/verify";

const WINDOW_MS = 60_000;
const MAX_CHECKS = 30;
const MAX_TOKEN = 2048;
const TOKEN_RE = /^[\x20-\x7e]+$/;

export type CheckRefusal =
  | { status: 422; code: "chat_check_required" | "chat_check_failed" }
  | { status: 429; code: "too_many_messages"; retryAfterS: number }
  | { status: 503; code: "chat_check_unavailable" };

/** Checks per member per minute, keyed `org:sub`: bounds the outbound calls a flood of bad tokens can cause. */
export function createCheckLimiter(now: () => number) {
  const hist = new Map<string, number[]>();
  const recent = (key: string, t: number) => (hist.get(key) ?? []).filter((x) => t - x < WINDOW_MS);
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
    prune(): void {
      const t = now();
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

/** The security check of one chat post (D270). Null = go on. Call it before the transaction, never inside. */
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
