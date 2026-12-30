import "server-only";
import { apiError } from "@/server/http/respond";
import { createCheckLimiter } from "./post-check";

declare global {
  var __simapMuteVoteLimiter: ReturnType<typeof createCheckLimiter> | undefined;
}

function limiter() {
  if (!globalThis.__simapMuteVoteLimiter) {
    const l = createCheckLimiter(() => Date.now());
    setInterval(() => l.prune(), 60_000).unref();
    globalThis.__simapMuteVoteLimiter = l;
  }
  return globalThis.__simapMuteVoteLimiter;
}

/**
 * D275: 30 vote requests (start or agree) a minute per org and member, so refused ones cannot keep locking a target's
 * row. In memory, apart from the post check's budget. Null = go on.
 */
export function limitMuteVotes(orgId: string, sub: string): Response | null {
  const retryAfterS = limiter().take(orgId, sub);
  if (retryAfterS === 0) return null;
  const res = apiError(429, "too_many_mute_requests");
  res.headers.set("Retry-After", String(retryAfterS));
  return res;
}
