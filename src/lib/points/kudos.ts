import { remainingBudget } from "@/lib/points/limits";

const OFFSET_MS = 7 * 3600_000;
const DAY_MS = 24 * 3600_000;

export type KudosWindows = {
  /** The UTC+7 Monday of the current ISO week, `YYYY-MM-DD` (the `kudos.week` value). */
  weekStart: string;
  /** The next Monday 00:00 UTC+7 as an ISO instant. */
  resetsAt: string;
  /** The UTC+7 calendar month as instants: `pairFrom` inclusive, `pairTo` exclusive (OQ-137). */
  pairFrom: string;
  pairTo: string;
};

/** PTS-07 / OQ-137: the UTC+7 week (Monday to Sunday) and calendar month of an instant. Fixed offset, no DST (D35). Throws on an invalid Date. */
export function kudosWindowsUtc7(now: Date): KudosWindows {
  const t = now.getTime();
  if (Number.isNaN(t)) throw new RangeError("kudosWindowsUtc7: invalid Date");
  const local = new Date(t + OFFSET_MS);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const monday = dayStart - ((local.getUTCDay() + 6) % 7) * DAY_MS;
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  return {
    weekStart: new Date(monday).toISOString().slice(0, 10),
    resetsAt: new Date(monday + 7 * DAY_MS - OFFSET_MS).toISOString(),
    pairFrom: new Date(Date.UTC(y, m, 1) - OFFSET_MS).toISOString(),
    pairTo: new Date(Date.UTC(y, m + 1, 1) - OFFSET_MS).toISOString(),
  };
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
