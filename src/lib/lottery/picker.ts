import type { DrawPhase } from "./panel";

/** Ticket numbers are three-digit strings and are never parsed, so leading zeros survive (GAM-03). */
export const sanitizeDigits = (raw: string): string => raw.replace(/\D/g, "").slice(0, 3);

/** The rows with a number typed in; empty rows are ignored. */
export const draftNumbers = (rows: readonly string[]): string[] => rows.filter((r) => r !== "");

export type DraftIssue = "incomplete" | "duplicate" | "held";

/** Per row: why it cannot be bought (null when fine or empty). `held` is the caller's numbers in the target draw. */
export function draftIssues(
  rows: readonly string[],
  held: readonly string[],
): (DraftIssue | null)[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    if (r === "") return null;
    if (!/^\d{3}$/.test(r)) return "incomplete";
    if (held.includes(r)) return "held";
    if (seen.has(r)) return "duplicate";
    seen.add(r);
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
}): BuyBlock | null {
  if (i.phase !== "selling") return "sales_closed";
  const numbers = draftNumbers(i.rows);
  if (numbers.length === 0) return "empty";
  if (draftIssues(i.rows, i.held).some((x) => x !== null)) return "invalid";
  if (numbers.length > i.remaining) return "cap";
  if (i.balance !== null && numbers.length * i.price > i.balance) return "short";
  return null;
}

const SPACE = 1000;

/**
 * A random three-digit number not in `taken`, or null when all 1000 are taken. Rejection sampling over a 16-bit source
 * keeps every free number equally likely.
 */
export function randomFree(taken: Iterable<string>, nextUint16: () => number): string | null {
  const used = new Set(taken);
  const free: string[] = [];
  for (let n = 0; n < SPACE; n++) {
    const s = String(n).padStart(3, "0");
    if (!used.has(s)) free.push(s);
  }
  if (free.length === 0) return null;
  const limit = Math.floor(65536 / free.length) * free.length;
  for (;;) {
    const u = nextUint16();
    if (u < limit) return free[u % free.length]!;
  }
}
