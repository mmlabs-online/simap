import { canonicalNumber } from "@/lib/lottery/match";
import { ticketCapFor, type MatchRule } from "@/lib/lottery/types";

export type BuyPlan =
  | { ok: true; total: number }
  | { ok: false; code: "number_taken" }
  | { ok: false; code: "ticket_cap"; cap: number; remaining: number }
  | { ok: false; code: "price_changed" }
  | { ok: false; code: "not_enough_points" };

/**
 * GAM-03 refusals that need the member's held numbers and balance, in order: number_taken, ticket_cap (500 per member
 * per draw on `exact`, 80 on `any_order`, where a digit set counts once, D219), price_changed (a given per-ticket `expectedPrice` that differs), not_enough_points.
 */
export function planPurchase(i: {
  rule: MatchRule;
  numbers: readonly number[];
  held: readonly number[];
  price: number;
  expectedPrice: number | null;
  spend: number;
}): BuyPlan {
  const key = i.rule === "any_order" ? canonicalNumber : (n: number) => n;
  const held = new Set(i.held.map(key));
  if (i.numbers.some((n) => held.has(key(n)))) return { ok: false, code: "number_taken" };
  if (i.rule === "any_order" && new Set(i.numbers.map(key)).size < i.numbers.length)
    return { ok: false, code: "number_taken" };
  const cap = ticketCapFor(i.rule);
  if (i.held.length + i.numbers.length > cap) {
    return {
      ok: false,
      code: "ticket_cap",
      cap,
      remaining: Math.max(0, cap - i.held.length),
    };
  }
  if (i.expectedPrice !== null && i.expectedPrice !== i.price)
    return { ok: false, code: "price_changed" };
  const total = i.price * i.numbers.length;
  if (i.spend < total) return { ok: false, code: "not_enough_points" };
  return { ok: true, total };
}
