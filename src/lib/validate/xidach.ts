/** Bodies of the xì dách endpoints (GAM-15): exact keys, canonical uuids, safe whole numbers from 0. */
import { isCanonicalUuid } from "./uuid";

export type OpenRoundInput = {
  requestId: string;
  roomId: string;
  minBet: number;
  maxBet: number;
  bank: number;
};
export type PlaceBetInput = { requestId: string; bet: number };

type Result<T> = { ok: true; value: T } | { ok: false };
const BAD = { ok: false } as const;

function exact(body: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  if (Object.keys(o).length !== keys.length || !keys.every((k) => Object.hasOwn(o, k))) return null;
  return o;
}

/** 0 and large numbers pass on: the 422 codes are the service's. */
const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

export function validateOpenRound(body: unknown): Result<OpenRoundInput> {
  const o = exact(body, ["requestId", "roomId", "minBet", "maxBet", "bank"]);
  if (!o || !isCanonicalUuid(o.requestId) || !isCanonicalUuid(o.roomId)) return BAD;
  if (!whole(o.minBet) || !whole(o.maxBet) || !whole(o.bank)) return BAD;
  const { requestId, roomId, minBet, maxBet, bank } = o;
  return { ok: true, value: { requestId, roomId, minBet, maxBet, bank } };
}

export function validatePlaceBet(body: unknown): Result<PlaceBetInput> {
  const o = exact(body, ["requestId", "bet"]);
  if (!o || !isCanonicalUuid(o.requestId) || !whole(o.bet)) return BAD;
  return { ok: true, value: { requestId: o.requestId, bet: o.bet } };
}
