import { endOfWorkDate, workDateUtc7 } from "@/lib/presence/work-date";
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

export type LoungeRefund = { item: LoungeItem; amount: number };

/** The one amount rule (OQ-195, OQ-197): half of `paid` rounded up for an item cut short while playing, else all of it. */
export function refundAmount(item: LoungeItem, playing: boolean): number {
  return item.paid <= 0 ? 0 : playing ? Math.ceil(item.paid / 2) : item.paid;
}

export type SettleSplit = {
  next: LoungeState | undefined;
  /** Items that ended. */
  played: LoungeItem[];
  /** The item playing at the day-end cutoff, if any (a stale state only). */
  cut: LoungeItem | null;
  /** Items that had not started at the day-end cutoff (a stale state only). */
  dropped: LoungeItem[];
};

/**
 * Moves the state past ended items. Each next head starts exactly when the previous one ended. A state of an earlier
 * UTC+7 work date counts as empty (day end, OQ-159): the cutoff is the end of its work date (or `now` if earlier), items
 * ended by then are played, the one playing at it is `cut`, the rest are `dropped`.
 */
export function settleSplit(s: LoungeState | undefined, now: number): SettleSplit {
  if (!s) return { next: undefined, played: [], cut: null, dropped: [] };
  const stale = s.workDate !== workDateUtc7(new Date(now));
  const limit = stale ? Math.min(endOfWorkDate(s.workDate), now) : now;
  let start = s.headStartedAtMs;
  let i = 0;
  while (i < s.items.length && limit >= start + s.items[i]!.durationMs) {
    start += s.items[i]!.durationMs;
    i++;
  }
  const played = s.items.slice(0, i);
  if (stale) {
    const cut = i < s.items.length && start < limit ? s.items[i]! : null;
    return { next: undefined, played, cut, dropped: s.items.slice(cut ? i + 1 : i) };
  }
  if (i === 0) return { next: s, played, cut: null, dropped: [] };
  if (i >= s.items.length) return { next: undefined, played, cut: null, dropped: [] };
  return {
    next: { workDate: s.workDate, headStartedAtMs: start, items: s.items.slice(i) },
    played,
    cut: null,
    dropped: [],
  };
}

export function settle(s: LoungeState | undefined, now: number): LoungeState | undefined {
  return settleSplit(s, now).next;
}

/** Day-end refunds: half for the cut item, full for the dropped ones, nothing for a zero amount. */
export function refundsOf(cut: LoungeItem | null, dropped: LoungeItem[]): LoungeRefund[] {
  const all: LoungeRefund[] = [
    ...(cut ? [{ item: cut, amount: refundAmount(cut, true) }] : []),
    ...dropped.map((item) => ({ item, amount: refundAmount(item, false) })),
  ];
  return all.filter((r) => r.amount > 0);
}

/** Refunds for the items of a same-day state that `drop` selects: the playing head (`now` after its start) half, else full. */
export function exitRefunds(
  s: LoungeState | undefined,
  drop: (item: LoungeItem) => boolean,
  now: number,
): LoungeRefund[] {
  if (!s) return [];
  const out: LoungeRefund[] = [];
  s.items.forEach((item, i) => {
    if (!drop(item)) return;
    const amount = refundAmount(item, i === 0 && now > s.headStartedAtMs);
    if (amount > 0) out.push({ item, amount });
  });
  return out;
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
): LoungeRefund | null {
  const item = s?.items.find((x) => x.id === itemId);
  if (!s || !item || item.paid <= 0) return null;
  return { item, amount: refundAmount(item, s.items[0] === item && now > s.headStartedAtMs) };
}
