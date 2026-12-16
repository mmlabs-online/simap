import { LOTTERY_MAX_TICKETS_PER_MEMBER, type BuyTicketsInput } from "@/lib/lottery/types";
import { isCanonicalUuid } from "@/lib/validate/uuid";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const NUMBER = /^\d{3}$/;

/** GAM-03 body: exact keys `requestId`, `drawId`, `numbers` (1..500 distinct "000".."999"), optional `expectedPrice`. */
export function validateBuyTicketsBody(
  body: unknown,
): { ok: true; value: BuyTicketsInput } | { ok: false } {
  if (!isRecord(body)) return { ok: false };
  const keys = Object.keys(body);
  const allowed = ["requestId", "drawId", "numbers", "expectedPrice"];
  if (!keys.every((k) => allowed.includes(k))) return { ok: false };
  if (!["requestId", "drawId", "numbers"].every((k) => Object.hasOwn(body, k)))
    return { ok: false };
  const { requestId, drawId, numbers, expectedPrice } = body;
  if (!isCanonicalUuid(requestId) || !isCanonicalUuid(drawId)) return { ok: false };
  if (
    !Array.isArray(numbers) ||
    numbers.length < 1 ||
    numbers.length > LOTTERY_MAX_TICKETS_PER_MEMBER ||
    !numbers.every((n): n is string => typeof n === "string" && NUMBER.test(n)) ||
    new Set(numbers).size !== numbers.length
  )
    return { ok: false };
  let price: number | null = null;
  if (Object.hasOwn(body, "expectedPrice")) {
    if (
      typeof expectedPrice !== "number" ||
      !Number.isInteger(expectedPrice) ||
      expectedPrice < 1 ||
      expectedPrice > 1000
    )
      return { ok: false };
    price = expectedPrice;
  }
  return { ok: true, value: { requestId, drawId, numbers, expectedPrice: price } };
}
