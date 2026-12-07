/** PRE-09 / OQ-125 limits for position writes, per member. */
export const POSITION_LIMITS = {
  perSecond: 5,
  per10s: 60,
  /** A position is cleared this long after the member's last room stream closed (OQ-120). */
  graceMs: 60_000,
} as const;

export type MoveRateDecision = { ok: true } | { ok: false; retryAfterS: number };

/**
 * At most 5 writes per second and 60 per 10 s. `recent` holds the member's accepted attempt times in epoch ms (any
 * order); older ones are ignored. `retryAfterS` is whole seconds, at least 1.
 */
export function decideMoveRate(recent: readonly number[], now: number): MoveRateDecision {
  const within = (ms: number) =>
    recent.filter((t) => now - t < ms && t <= now).sort((a, b) => b - a);
  const lastSecond = within(1000);
  if (lastSecond.length >= POSITION_LIMITS.perSecond) {
    const oldest = lastSecond[POSITION_LIMITS.perSecond - 1]!;
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((oldest + 1000 - now) / 1000)) };
  }
  const last10 = within(10_000);
  if (last10.length >= POSITION_LIMITS.per10s) {
    const oldest = last10[POSITION_LIMITS.per10s - 1]!;
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((oldest + 10_000 - now) / 1000)) };
  }
  return { ok: true };
}
