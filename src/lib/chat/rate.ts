/** PRE-08 / D92 limits, shared by the validator, the rate decision and the server. */
export const CHAT_LIMITS = {
  maxBodyCodePoints: 500,
  perSecond: 1,
  perMinute: 20,
  retentionDays: 7,
  pageSize: 50,
  cleanupBatch: 500,
} as const;

export type ChatRateDecision = { ok: true } | { ok: false; retryAfterS: number };

/**
 * Rate limit per member: at most 1 message per second and 20 per minute. `recent` holds the member's message times
 * (any order); rows older than the window are ignored. `retryAfterS` is whole seconds, at least 1.
 */
export function decideChatRate(recent: readonly Date[], now: Date): ChatRateDecision {
  const t = now.getTime();
  const ages = recent.map((d) => d.getTime()).sort((a, b) => b - a);
  const last = ages[0];
  if (last !== undefined && t - last < 1000) {
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((last + 1000 - t) / 1000)) };
  }
  const inMinute = ages.filter((x) => t - x < 60_000);
  if (inMinute.length >= CHAT_LIMITS.perMinute) {
    const oldest = inMinute[CHAT_LIMITS.perMinute - 1]!;
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((oldest + 60_000 - t) / 1000)) };
  }
  return { ok: true };
}
