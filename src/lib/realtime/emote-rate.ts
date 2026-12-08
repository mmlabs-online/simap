/** PRE-11 limits for emotes, per member. */
export const EMOTE_LIMITS = { gapMs: 2000, perMinute: 10 } as const;

const WINDOW_MS = 60_000;

export type EmoteRateDecision = { ok: true } | { ok: false; retryAfterS: number };

/**
 * At most 1 emote per 2 s and 10 per minute. `recent` holds the member's accepted attempt times in epoch ms (any
 * order); older and future ones are ignored. `retryAfterS` is whole seconds, at least 1.
 */
export function decideEmoteRate(recent: readonly number[], now: number): EmoteRateDecision {
  const inWindow = recent.filter((t) => now - t < WINDOW_MS && t <= now).sort((a, b) => b - a);
  const last = inWindow[0];
  if (last !== undefined && now - last < EMOTE_LIMITS.gapMs) {
    return {
      ok: false,
      retryAfterS: Math.max(1, Math.ceil((last + EMOTE_LIMITS.gapMs - now) / 1000)),
    };
  }
  if (inWindow.length >= EMOTE_LIMITS.perMinute) {
    const oldest = inWindow[EMOTE_LIMITS.perMinute - 1]!;
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)) };
  }
  return { ok: true };
}
