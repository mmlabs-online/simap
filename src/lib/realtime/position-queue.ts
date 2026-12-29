/** One position write of the own character (PRE-09): a destination, or "back at the seat". */
export type PositionWrite =
  /** `ask` (PRE-17): the character waits for the answer before walking; "any" = this place or any of the scene. */
  { kind: "move"; x: number; y: number; sit: boolean; ask?: "spot" | "any" } | { kind: "reset" };

/** One write in flight, at most one queued (the newest replaces it), and a hold after a 429. */
export type QueueState = {
  inFlight: PositionWrite | null;
  queued: PositionWrite | null;
  holdUntil: number | null;
};

export type WriteResult = { ok: true } | { ok: false; code: string; retryAfterS?: number };

export const EMPTY_QUEUE: QueueState = { inFlight: null, queued: null, holdUntil: null };

/** Latest wins: a newer write replaces the queued one. */
export const queueWrite = (s: QueueState, w: PositionWrite): QueueState => ({ ...s, queued: w });

/** What to send now, and when to look again (a 429 hold) or null. Nothing goes out while one is in flight. */
export function due(
  s: QueueState,
  now: number,
): { state: QueueState; send: PositionWrite | null; wakeAt: number | null } {
  if (s.inFlight !== null || s.queued === null) return { state: s, send: null, wakeAt: null };
  if (s.holdUntil !== null && now < s.holdUntil) {
    return { state: s, send: null, wakeAt: s.holdUntil };
  }
  return {
    state: { inFlight: s.queued, queued: null, holdUntil: null },
    send: s.queued,
    wakeAt: null,
  };
}

/**
 * The in-flight write ended. A 429 keeps the write (a newer queued one wins) and holds until `Retry-After`; any other
 * refusal drops it (never retried blindly) and reports the code.
 */
export function writeDone(
  s: QueueState,
  r: WriteResult,
  now: number,
): { state: QueueState; refused: { code: string; write: PositionWrite } | null; limited: boolean } {
  const sent = s.inFlight;
  const state = { ...s, inFlight: null };
  if (r.ok || sent === null) return { state, refused: null, limited: false };
  if (r.code === "too_many_moves") {
    return {
      state: {
        inFlight: null,
        queued: s.queued ?? sent,
        holdUntil: now + (r.retryAfterS ?? 5) * 1000,
      },
      refused: null,
      limited: true,
    };
  }
  return { state, refused: { code: r.code, write: sent }, limited: false };
}
