import { LOTTERY_MAX_TICKETS_PER_MEMBER } from "@/lib/lottery/types";

export type BuyPlan =
  | { ok: true; total: number }
  | { ok: false; code: "number_taken" }
  | { ok: false; code: "ticket_cap"; cap: number; remaining: number }
  | { ok: false; code: "price_changed" }
  | { ok: false; code: "not_enough_points" };

/**
 * GAM-03 refusals that need the member's held numbers and balance, in order: number_taken, ticket_cap (500 per member
 * per draw, OQ-257), price_changed (a given per-ticket `expectedPrice` that differs), not_enough_points.
 */
export function planPurchase(i: {
  numbers: readonly number[];
  held: readonly number[];
  price: number;
  expectedPrice: number | null;
  spend: number;
}): BuyPlan {
  const held = new Set(i.held);
  if (i.numbers.some((n) => held.has(n))) return { ok: false, code: "number_taken" };
  if (i.held.length + i.numbers.length > LOTTERY_MAX_TICKETS_PER_MEMBER) {
    return {
      ok: false,
      code: "ticket_cap",
      cap: LOTTERY_MAX_TICKETS_PER_MEMBER,
      remaining: Math.max(0, LOTTERY_MAX_TICKETS_PER_MEMBER - i.held.length),
    };
  }
  if (i.expectedPrice !== null && i.expectedPrice !== i.price)
    return { ok: false, code: "price_changed" };
  const total = i.price * i.numbers.length;
  if (i.spend < total) return { ok: false, code: "not_enough_points" };
  return { ok: true, total };
}
