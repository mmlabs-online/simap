import type { KudosBudgetDto } from "@/lib/points/kudos";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { pointsReason, type KudosInput } from "@/lib/validate/points";
import { kudosCopy } from "../copy/kudos";

export { REASON_MAX, reasonLength } from "../points/grant-form";

/** The budget line of the dialog; `noBudget` when nothing is left. */
export function budgetSummary(b: KudosBudgetDto): { text: string; noBudget: boolean } {
  const left = Math.max(0, b.remaining);
  return { text: kudosCopy.budget(left, b.weeklyBudget), noBudget: left === 0 };
}

export type ThanksCheck = { ok: true; reason: string } | { ok: false; text: string };

/** Client-side check before the POST; the server stays the authority. */
export function validateThanks(reason: string): ThanksCheck {
  const r = pointsReason(reason);
  if (r !== null) return { ok: true, reason: r };
  return {
    ok: false,
    text:
      reason.trim() === "" ? kudosCopy.refusals.reasonRequired : kudosCopy.refusals.reasonInvalid,
  };
}

/** The POST body for a reason that passed `validateThanks`. */
export function toKudosInput(reason: string, memberId: string, requestId: string): KudosInput {
  return { memberId, reason: reason.normalize("NFC").trim(), requestId };
}

export type ThanksState = {
  budget: KudosBudgetDto | null;
  reason: string;
  error: string | null;
  submitting: boolean;
  sent: boolean;
};

export type ThanksAction =
  | { type: "budgetLoaded"; budget: KudosBudgetDto }
  | { type: "reason"; value: string }
  | { type: "error"; text: string }
  | { type: "submit" }
  | { type: "sendOk"; budget: KudosBudgetDto }
  | { type: "refused"; text: string; remaining?: number };

export const initialThanks: ThanksState = {
  budget: null,
  reason: "",
  error: null,
  submitting: false,
  sent: false,
};

export function thanksReducer(s: ThanksState, a: ThanksAction): ThanksState {
  switch (a.type) {
    case "budgetLoaded":
      return { ...s, budget: a.budget };
    case "reason":
      return { ...s, reason: a.value };
    case "error":
      return { ...s, error: a.text };
    case "submit":
      return { ...s, submitting: true, error: null };
    case "sendOk":
      return { ...s, submitting: false, error: null, budget: a.budget, sent: true };
    case "refused": {
      const left = a.remaining;
      return {
        ...s,
        submitting: false,
        error: a.text,
        budget: s.budget && left !== undefined ? { ...s.budget, remaining: left } : s.budget,
      };
    }
  }
}

/** The UTC+7 date of a sent item; an invalid ISO string is returned as is. */
export function sentDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : workDateUtc7(d);
}
