import { remainingBudget } from "@/lib/points/limits";
import { weekWindowUtc7 } from "@/lib/points/week";

export type KudosWindows = {
  /** The UTC+7 Monday of the current ISO week, `YYYY-MM-DD` (the `kudos.week` value). */
  weekStart: string;
  /** The next Monday 00:00 UTC+7 as an ISO instant. */
  resetsAt: string;
  /** The same UTC+7 week as instants: `pairFrom` inclusive, `pairTo` exclusive (OQ-137, amended D209). */
  pairFrom: string;
  pairTo: string;
};

/** PTS-07 / OQ-137 (D209): the UTC+7 week (Monday to Sunday) of an instant; the pair limit counts in the same week. Throws on an invalid Date. */
export function kudosWindowsUtc7(now: Date): KudosWindows {
  const w = weekWindowUtc7(now);
  return { weekStart: w.weekStart, resetsAt: w.to, pairFrom: w.from, pairTo: w.to };
}

/** The sender's remaining Thanks this week; never negative (the Admin may lower the budget below what is used). */
export function remainingKudos(weeklyBudget: number, used: number): number {
  return remainingBudget(weeklyBudget, used);
}

export type KudosLimitResult =
  | { ok: true }
  | { ok: false; code: "self_kudos" }
  | { ok: false; code: "kudos_budget"; cap: number; remaining: 0 }
  | { ok: false; code: "kudos_pair_limit"; cap: number };

/** PTS-07: self, then the weekly budget, then the pair limit (both directions counted together in `pairCount`). */
export function checkKudosLimits(a: {
  self: boolean;
  weeklyBudget: number;
  usedThisWeek: number;
  pairLimit: number;
  pairCount: number;
}): KudosLimitResult {
  if (a.self) return { ok: false, code: "self_kudos" };
  if (remainingKudos(a.weeklyBudget, a.usedThisWeek) === 0) {
    return { ok: false, code: "kudos_budget", cap: a.weeklyBudget, remaining: 0 };
  }
  if (a.pairCount >= a.pairLimit) {
    return { ok: false, code: "kudos_pair_limit", cap: a.pairLimit };
  }
  return { ok: true };
}

export type KudosBudgetDto = {
  weeklyBudget: number;
  used: number;
  remaining: number;
  /** What the recipient earns (the org's kudos points). */
  points: number;
  weekStart: string;
  resetsAt: string;
};

export type SentKudosItem = {
  /** The request id of the send. */
  id: string;
  to: { id: string; displayName: string | null };
  reason: string;
  points: number;
  createdAt: string;
};

export type KudosSendResponse = { kudos: SentKudosItem; budget: KudosBudgetDto };
