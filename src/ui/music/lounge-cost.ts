import type { PointsBalanceDto, PointsPublicSettings } from "@/lib/points/history";
import { musicCopy } from "../copy/music";
import type { SubmitOutcome } from "../points/request-id";
import type { UploadForm } from "./music-state";

const copy = musicCopy.lounge;

/** The three lounge prices in cookies (PTS-12). Upload is the upload price alone; the total adds the queue price. */
export type LoungePrices = { upload: number; queue: number; skip: number };

/** What the lounge panel knows about prices and the member's balance. Pure; no React. */
export type LoungeCost =
  | { kind: "off" }
  | { kind: "loading" }
  | { kind: "failed" }
  | {
      kind: "on";
      prices: LoungePrices;
      spend: number | null;
      balance: "loading" | "ready" | "failed";
    };

type Read<T> = { ok: true; value: T } | { ok: false; code: string };

/** The settings read: failure fails closed, points off is `off`, on carries the prices with the balance still loading. */
export function costFromSettings(r: Read<PointsPublicSettings>): LoungeCost {
  if (!r.ok) return { kind: "failed" };
  if (!r.value.enabled) return { kind: "off" };
  return {
    kind: "on",
    prices: {
      upload: r.value.musicUploadPrice,
      queue: r.value.musicQueuePrice,
      skip: r.value.musicSkipPrice,
    },
    spend: null,
    balance: "loading",
  };
}

/** The balance read. `points_off` means the settings read was stale: the cost turns off and the caller refreshes the gate. */
export function costWithBalance(
  cost: LoungeCost,
  r: Read<PointsBalanceDto>,
): { cost: LoungeCost; pointsOff: boolean } {
  if (cost.kind !== "on") return { cost, pointsOff: false };
  if (r.ok) return { cost: { ...cost, spend: r.value.spend, balance: "ready" }, pointsOff: false };
  if (r.code === "points_off") return { cost: { kind: "off" }, pointsOff: true };
  return { cost: { ...cost, balance: "failed" }, pointsOff: false };
}

export type PricePick = (p: LoungePrices) => number;
export const addPrice: PricePick = (p) => p.queue;
/** Same total as the server charge plan: upload price plus queue price. */
export const uploadPrice: PricePick = (p) => p.upload + p.queue;
export const skipPrice: PricePick = (p) => p.skip;

/** The price the member saw, sent as `expectedPrice`; null while no price is shown. */
export const expectedPriceOf = (cost: LoungeCost, pick: PricePick): number | null =>
  cost.kind === "on" ? pick(cost.prices) : null;

export type CostCheck =
  | { ok: true }
  | { ok: false; reason: "short"; need: number; spend: number }
  | { ok: false; reason: "loading" | "unavailable" };

/** Can the member pay? Fails closed while prices or balance are unknown; a price of 0 needs no balance. */
export function costCheck(cost: LoungeCost, pick: PricePick): CostCheck {
  if (cost.kind === "off") return { ok: true };
  if (cost.kind === "loading") return { ok: false, reason: "loading" };
  if (cost.kind === "failed") return { ok: false, reason: "unavailable" };
  const price = pick(cost.prices);
  if (price === 0) return { ok: true };
  if (cost.balance === "loading" || cost.spend === null) return { ok: false, reason: "loading" };
  if (cost.balance === "failed") return { ok: false, reason: "unavailable" };
  return cost.spend >= price
    ? { ok: true }
    : { ok: false, reason: "short", need: price - cost.spend, spend: cost.spend };
}

/** The reason text of a blocked check, null when it is ok. */
export function costReason(check: CostCheck): string | null {
  if (check.ok) return null;
  if (check.reason === "short") return copy.needMore(check.need, check.spend);
  return check.reason === "loading" ? copy.costLoading : copy.costFailed;
}

export type SkipControl = {
  /** The visible text as plain text. */
  text: string;
  /** Set when the price is shown with the cookie icon ("Skip · 2 cookies"). */
  priceShown: number | null;
  aria: string;
  /** A paid skip of another member's item asks first. */
  confirm: boolean;
  /** The expectedPrice a click without a confirm sends: null while points are off. */
  send: number | null;
};

/** The Skip button of the playing item. Another's item shows only while points are on (OQ-203). */
export function skipControl(o: {
  cost: LoungeCost;
  own: boolean;
  title: string;
}): SkipControl | null {
  const make = (text: string, priceShown: number | null, confirm: boolean): SkipControl => ({
    text,
    priceShown,
    aria: copy.skipAria(text, o.title),
    confirm,
    send: expectedPriceOf(o.cost, skipPrice),
  });
  if (o.cost.kind !== "on") return o.own ? make(copy.skip, null, false) : null;
  if (o.own) return make(copy.skipFree, null, false);
  const price = skipPrice(o.cost.prices);
  return price === 0
    ? make(copy.skipFree, null, false)
    : make(copy.priced(copy.skip, price), price, true);
}

/** Domain refusals: a 4xx before any write. Everything else may have written (D168). */
const REFUSED = new Set([
  "not_found",
  "invalid_request",
  "not_a_lounge",
  "not_allowed",
  "not_checked_in",
  "not_checked_in_here",
  "track_hidden",
  "already_queued",
  "queue_limit",
  "queue_full",
  "price_changed",
  "not_enough_points",
  "licence_not_confirmed",
  "invalid_option",
  "audio_invalid",
  "audio_too_large",
  "audio_too_long",
  "library_full",
  "member_quota",
]);

/** The D168 outcome of a lounge result, from its code (the lounge results carry no HTTP status). */
export function loungeOutcome(r: { ok: true } | { ok: false; code: string }): SubmitOutcome {
  if (r.ok) return "success";
  return REFUSED.has(r.code) ? "refused" : "unknown";
}

export type RequestRef = { key: string; id: string };

/** The same id for the same key; a new one for another key. */
export function requestIdFor(prev: RequestRef | null, key: string, gen: () => string): RequestRef {
  return prev && prev.key === key ? prev : { key, id: gen() };
}

const fileIds = new WeakMap<File, number>();
let nextFileId = 0;
/** One replay key per file object, title and artist; the licence does not change what is written. */
export function uploadRequestKey(form: UploadForm): string {
  let n = 0;
  if (form.file) {
    n = fileIds.get(form.file) ?? ++nextFileId;
    fileIds.set(form.file, n);
  }
  return JSON.stringify([n, form.title, form.artist]);
}
