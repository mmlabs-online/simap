import type { PointsSettings } from "@/lib/points/settings";

/** The Manager's monthly budget left; never negative (the Admin may lower the budget below what is used). */
export function remainingBudget(budget: number, used: number): number {
  return Math.max(0, budget - used);
}

export type GrantLimitResult =
  | { ok: true }
  | { ok: false; limit: "per_grant" | "monthly"; cap: number; remaining: number | null };

/**
 * PTS-03 / OQ-136: a grant against the per-grant cap and, for a Manager, the monthly budget (`usedThisMonth` = the
 * grantor's grant and mission rows in the UTC+7 month). `tier` is the verified token tier, never a stored member column
 * (D127); the D86 super-admin arrives as `admin`.
 */
export function checkGrantLimit(a: {
  tier: "manager" | "admin";
  amount: number;
  settings: Pick<PointsSettings, "managerGrantCap" | "managerMonthlyBudget" | "adminGrantCap">;
  usedThisMonth: number;
}): GrantLimitResult {
  const { tier, amount, settings } = a;
  if (tier === "admin") {
    return amount > settings.adminGrantCap
      ? { ok: false, limit: "per_grant", cap: settings.adminGrantCap, remaining: null }
      : { ok: true };
  }
  const remaining = remainingBudget(settings.managerMonthlyBudget, a.usedThisMonth);
  if (amount > settings.managerGrantCap) {
    return { ok: false, limit: "per_grant", cap: settings.managerGrantCap, remaining };
  }
  if (amount > remaining) {
    return { ok: false, limit: "monthly", cap: settings.managerMonthlyBudget, remaining };
  }
  return { ok: true };
}
