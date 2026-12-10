/** Upper bounds of the optional `expectedPrice` (the most a price of 1000 can sum to): add, upload (upload + queue). */
export const EXPECTED_PRICE_MAX_ADD = 1000;
export const EXPECTED_PRICE_MAX_UPLOAD = 2000;
export const EXPECTED_PRICE_MAX_SKIP = 1000;

export type MusicChargeRow = { source: "music_upload" | "music_queue"; amount: number };

export type MusicChargePlan =
  | { ok: true; rows: MusicChargeRow[]; paidUpload: number; paidQueue: number; total: number }
  | { ok: false; code: "price_changed" | "not_enough_points" };

/**
 * PTS-12 charge for a lounge add (`prices.upload` absent) or upload. Points off: nothing is written or checked. A price
 * of 0 writes no row. `price_changed` (a given `expectedPrice` that differs from the total) comes before
 * `not_enough_points` (the spend balance is below the total).
 */
export function musicChargePlan(i: {
  enabled: boolean;
  prices: { upload?: number; queue: number };
  expectedPrice: number | null;
  spend: number;
}): MusicChargePlan {
  if (!i.enabled) return { ok: true, rows: [], paidUpload: 0, paidQueue: 0, total: 0 };
  const paidUpload = i.prices.upload ?? 0;
  const paidQueue = i.prices.queue;
  const total = paidUpload + paidQueue;
  if (i.expectedPrice !== null && i.expectedPrice !== total)
    return { ok: false, code: "price_changed" };
  if (total > 0 && i.spend < total) return { ok: false, code: "not_enough_points" };
  const rows: MusicChargeRow[] = [];
  if (paidUpload > 0) rows.push({ source: "music_upload", amount: -paidUpload });
  if (paidQueue > 0) rows.push({ source: "music_queue", amount: -paidQueue });
  return { ok: true, rows, paidUpload, paidQueue, total };
}

export type SkipPlan =
  | { ok: true; charge: number; refund: number }
  | { ok: false; code: "not_allowed" | "price_changed" | "not_enough_points" };

/**
 * PTS-12 skip of the playing item. Own item: free, no refund (`expectedPrice` ignored). Another's item: points off is
 * `not_allowed` (OQ-203), then `price_changed` (a given `expectedPrice` differs from the skip price), then
 * `not_enough_points`; it charges the skip price and refunds the owner ceil(paid / 2) (OQ-197).
 */
export function planSkip(i: {
  own: boolean;
  enabled: boolean;
  skipPrice: number;
  expectedPrice: number | null;
  spend: number;
  paid: number;
}): SkipPlan {
  if (i.own) return { ok: true, charge: 0, refund: 0 };
  if (!i.enabled) return { ok: false, code: "not_allowed" };
  if (i.expectedPrice !== null && i.expectedPrice !== i.skipPrice)
    return { ok: false, code: "price_changed" };
  if (i.skipPrice > 0 && i.spend < i.skipPrice) return { ok: false, code: "not_enough_points" };
  return { ok: true, charge: i.skipPrice, refund: Math.ceil(i.paid / 2) };
}
