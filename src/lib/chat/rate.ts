/** PRE-08 / D92 limits, shared by the validator, the rate decision and the server. */
export const CHAT_LIMITS = {
  maxBodyCodePoints: 500,
  perSecond: 1,
  perMinute: 20,
  retentionDays: 7,
  pageSize: 50,
  cleanupBatch: 500,
  /** PRE-08 Images (OQ-224): image messages per member per 10 minutes. */
  imagesPer10Min: 10,
  /** PRE-08 Images (OQ-224): live chat image bytes per org (250 MB). */
  orgImageCapBytes: 250 * 1_048_576,
  /** OQ-223: expired image messages of the whole org deleted by one image post. */
  orgImageSweepBatch: 20,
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

/**
 * Image messages per member: at most 10 per 10 minutes. `recent` holds the member's image-message times (any order);
 * rows older than the window are ignored. `retryAfterS` is whole seconds, at least 1.
 */
export function decideImageRate(recent: readonly Date[], now: Date): ChatRateDecision {
  const t = now.getTime();
  const window = 600_000;
  const ages = recent
    .map((d) => d.getTime())
    .filter((x) => t - x < window)
    .sort((a, b) => b - a);
  if (ages.length < CHAT_LIMITS.imagesPer10Min) return { ok: true };
  const oldest = ages[CHAT_LIMITS.imagesPer10Min - 1]!;
  return { ok: false, retryAfterS: Math.max(1, Math.ceil((oldest + window - t) / 1000)) };
}
