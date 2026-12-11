import { workDateUtc7 } from "@/lib/presence/work-date";

/** The UTC+7 month of an instant as its first day (`YYYY-MM-01`), the form of `points_ledger.earn_month`. Throws on an invalid Date. */
export function earnMonthUtc7(now: Date): string {
  return workDateUtc7(now).slice(0, 8) + "01";
}
