import { workDateUtc7 } from "@/lib/presence/work-date";
import { MUSIC_LIMITS } from "./types";

// Lounge queue model (PRE-15): strict FIFO over an in-memory state. A track end needs no timer: every read or write
// settles the state past ended tracks by their stored durations, so the result equals a timer's (PRE-13).

export type LoungeItem = {
  id: string;
  trackId: string;
  memberId: string;
  durationMs: number;
  /** The queue price paid for this item, 0 when free (PTS-12, OQ-200); never sent to clients. */
  paid: number;
};

/** `items` is never empty (an empty queue is `undefined`); `items[0]` plays and started at `headStartedAtMs`. */
export type LoungeState = { workDate: string; headStartedAtMs: number; items: LoungeItem[] };

/**
 * Moves the state past ended items. Each next head starts exactly when the previous one ended. A state of an earlier
 * UTC+7 work date counts as empty, even if its head is still playing (day end, OQ-159).
 */
export function settle(s: LoungeState | undefined, now: number): LoungeState | undefined {
  if (!s) return undefined;
  if (s.workDate !== workDateUtc7(new Date(now))) return undefined;
  let start = s.headStartedAtMs;
  let i = 0;
  while (i < s.items.length && now >= start + s.items[i]!.durationMs) {
    start += s.items[i]!.durationMs;
    i++;
  }
  if (i === 0) return s;
  if (i >= s.items.length) return undefined;
  return { workDate: s.workDate, headStartedAtMs: start, items: s.items.slice(i) };
}

export type PlanAdd =
  | { ok: true; next: LoungeState }
  | { ok: false; code: "already_queued" | "queue_limit" | "queue_full" };

/**
 * Queue limits for one more item of `memberId`: pending items plus open upload reservations (`reserved` holds the
 * member id of each) count. `queue_limit` before `queue_full`.
 */
export function queueLimit(
  s: LoungeState | undefined,
  memberId: string,
  reserved: readonly string[] = [],
): "queue_limit" | "queue_full" | null {
  const own =
    (s?.items.filter((x) => x.memberId === memberId).length ?? 0) +
    reserved.filter((m) => m === memberId).length;
  if (own >= MUSIC_LIMITS.loungePerMember) return "queue_limit";
  if ((s?.items.length ?? 0) + reserved.length >= MUSIC_LIMITS.loungeQueueMax) return "queue_full";
  return null;
}

/**
 * Appends an item to a settled state. Refusals in order: `already_queued`, `queue_limit`, `queue_full`. `reserved`
 * (member ids of open upload reservations) counts toward both limits.
 */
export function planAdd(
  s: LoungeState | undefined,
  item: LoungeItem,
  now: number,
  reserved: readonly string[] = [],
): PlanAdd {
  if (s?.items.some((x) => x.trackId === item.trackId))
    return { ok: false, code: "already_queued" };
  const limit = queueLimit(s, item.memberId, reserved);
  if (limit) return { ok: false, code: limit };
  if (!s) {
    return {
      ok: true,
      next: { workDate: workDateUtc7(new Date(now)), headStartedAtMs: now, items: [item] },
    };
  }
  return { ok: true, next: { ...s, items: [...s.items, item] } };
}

export type Edit = { next: LoungeState | undefined; changed: boolean };

/** Drops every item `drop` selects. A dropped head makes the next item start at `now`. */
export function trim(
  s: LoungeState | undefined,
  drop: (item: LoungeItem) => boolean,
  now: number,
): Edit {
  if (!s) return { next: undefined, changed: false };
  const items = s.items.filter((x) => !drop(x));
  if (items.length === s.items.length) return { next: s, changed: false };
  if (items.length === 0) return { next: undefined, changed: true };
  const headKept = items[0] === s.items[0];
  return {
    next: { workDate: s.workDate, headStartedAtMs: headKept ? s.headStartedAtMs : now, items },
    changed: true,
  };
}

/** Removes one item by id; an unknown id changes nothing. */
export function removeItem(s: LoungeState | undefined, id: string, now: number): Edit {
  return trim(s, (x) => x.id === id, now);
}

/**
 * The refund an Admin remove of `itemId` owes its owner (OQ-195): half (rounded up) of `paid` for the playing head
 * (`now` after its start, cut short), else all of `paid`. Null when the item is not queued or paid nothing.
 */
export function dropRefund(
  s: LoungeState | undefined,
  itemId: string,
  now: number,
): { item: LoungeItem; amount: number } | null {
  const item = s?.items.find((x) => x.id === itemId);
  if (!s || !item || item.paid <= 0) return null;
  const playing = s.items[0] === item && now > s.headStartedAtMs;
  return { item, amount: playing ? Math.ceil(item.paid / 2) : item.paid };
}
