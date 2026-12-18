import { canonicalDigits } from "./match";
import type { DrawPhase } from "./panel";
import type { MatchRule } from "./types";

/** The identity of a ticket within a draw: the number itself, or its sorted digits on an `any_order` draw (D219). */
const keyOf = (n: string, rule: MatchRule): string =>
  rule === "any_order" ? canonicalDigits(Number(n)) : n;

/** Ticket numbers are three-digit strings and are never parsed, so leading zeros survive (GAM-03). */
export const sanitizeDigits = (raw: string): string => raw.replace(/\D/g, "").slice(0, 3);

/** The rows with a number typed in; empty rows are ignored. */
export const draftNumbers = (rows: readonly string[]): string[] => rows.filter((r) => r !== "");

export type DraftIssue = "incomplete" | "duplicate" | "held";

/** Per row: why it cannot be bought (null when fine or empty). `held` is the caller's numbers in the target draw. */
export function draftIssues(
  rows: readonly string[],
  held: readonly string[],
  rule: MatchRule = "exact",
): (DraftIssue | null)[] {
  const seen = new Set<string>();
  const heldKeys = new Set(held.map((h) => keyOf(h, rule)));
  return rows.map((r) => {
    if (r === "") return null;
    if (!/^\d{3}$/.test(r)) return "incomplete";
    const k = keyOf(r, rule);
    if (heldKeys.has(k)) return "held";
    if (seen.has(k)) return "duplicate";
    seen.add(k);
    return null;
  });
}

export type BuyBlock = "sales_closed" | "empty" | "invalid" | "cap" | "short";

/** The first reason the Buy button is disabled, or null. An unknown balance never blocks (the server decides). */
export function buyBlock(i: {
  rows: readonly string[];
  held: readonly string[];
  remaining: number;
  price: number;
  balance: number | null;
  phase: DrawPhase;
  rule?: MatchRule;
}): BuyBlock | null {
  if (i.phase !== "selling") return "sales_closed";
  const numbers = draftNumbers(i.rows);
  if (numbers.length === 0) return "empty";
  if (draftIssues(i.rows, i.held, i.rule).some((x) => x !== null)) return "invalid";
  if (numbers.length > i.remaining) return "cap";
  if (i.balance !== null && numbers.length * i.price > i.balance) return "short";
  return null;
}

const SPACE = 1000;

/**
 * A random three-digit number not in `taken`, or null when none is free. Rejection sampling over a 16-bit source keeps
 * every free number equally likely. On `any_order` a number is taken when its digit set is (OQ-301: each digit uniform,
 * retried while the set is held, which is uniform over the free numbers).
 */
export function randomFree(
  taken: Iterable<string>,
  nextUint16: () => number,
  rule: MatchRule = "exact",
): string | null {
  const used = new Set([...taken].map((t) => keyOf(t, rule)));
  const free: string[] = [];
  for (let n = 0; n < SPACE; n++) {
    const s = String(n).padStart(3, "0");
    if (!used.has(keyOf(s, rule))) free.push(s);
  }
  if (free.length === 0) return null;
  const limit = Math.floor(65536 / free.length) * free.length;
  for (;;) {
    const u = nextUint16();
    if (u < limit) return free[u % free.length]!;
  }
}

export type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
/** The ticket being built: hundreds, tens, units; null while a digit is not chosen yet. */
export type Pick = readonly [Digit | null, Digit | null, Digit | null];

export const EMPTY_PICK: Pick = [null, null, null];

/** A new pick with the digit at `pos` set. */
export function setDigit(p: Pick, pos: 0 | 1 | 2, d: Digit): Pick {
  const next: [Digit | null, Digit | null, Digit | null] = [p[0], p[1], p[2]];
  next[pos] = d;
  return next;
}

/** The three-digit string of a complete pick (leading zeros kept), else null. */
export function pickNumber(p: Pick): string | null {
  return p[0] === null || p[1] === null || p[2] === null ? null : p.join("");
}

/** The pick of a three-digit number string. */
export function pickFromNumber(n: string): Pick {
  return [0, 1, 2].map((i) => Number(n[i]) as Digit) as unknown as Pick;
}

export type SlipRefusal =
  | { reason: "held" | "duplicate" }
  | { reason: "same"; as: string; held: boolean };

/**
 * Adds `n` to the slip unless the caller holds it in the draw (`held`) or it is already on the slip (`duplicate`). On an
 * `any_order` draw the same digits in another order are refused as `same` (581 = 158) and an added ticket keeps
 * the picked order (D228).
 */
export function addToSlip(
  slip: readonly string[],
  n: string,
  held: readonly string[],
  rule: MatchRule = "exact",
): { ok: true; slip: string[] } | ({ ok: false } & SlipRefusal) {
  if (held.includes(n)) return { ok: false, reason: "held" };
  if (slip.includes(n)) return { ok: false, reason: "duplicate" };
  if (rule === "exact") return { ok: true, slip: [...slip, n] };
  const key = keyOf(n, rule);
  const inHeld = held.find((h) => keyOf(h, rule) === key);
  if (inHeld !== undefined) return { ok: false, reason: "same", as: inHeld, held: true };
  const inSlip = slip.find((x) => keyOf(x, rule) === key);
  if (inSlip !== undefined) return { ok: false, reason: "same", as: inSlip, held: false };
  return { ok: true, slip: [...slip, n] };
}
