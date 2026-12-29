import type { OpenFields, Sheet } from "@/lib/xidach/sheet";
import type { LockedRequest } from "./round-flow";

/** What the member typed into the open and bet forms; empty = the form's own defaults. */
export type Draft = { typed: Partial<OpenFields>; bet: string | null };

export const EMPTY_DRAFT: Draft = { typed: {}, bet: null };

/**
 * The draft as the sheet now stands. What was sent and is unanswered or locked stays in the fields when it ends without
 * success. Leaving the forms (for the round, or closing) empties them, so the next round starts from its defaults.
 */
export function nextDraft(
  draft: Draft,
  sheet: Sheet["kind"],
  pending: LockedRequest | null,
): Draft {
  if (sheet !== "open" && sheet !== "bet" && sheet !== "loading") return EMPTY_DRAFT;
  if (pending?.kind === "open") {
    const { minBet, maxBet, bank } = pending.body;
    return {
      ...draft,
      typed: { minBet: String(minBet), maxBet: String(maxBet), bank: String(bank) },
    };
  }
  return pending ? { ...draft, bet: String(pending.body.bet) } : draft;
}
