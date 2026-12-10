import type { PointsBalanceDto } from "@/lib/points/history";
import type { PointsMemberResult } from "./points-member-api";

/** The spend balance for the header, or null on any refusal or malformed answer (show nothing). */
export function balanceFromResult(r: PointsMemberResult<PointsBalanceDto>): number | null {
  if (!r.ok) return null;
  const spend = (r.value as { spend?: unknown } | null)?.spend;
  return typeof spend === "number" && Number.isFinite(spend) ? spend : null;
}
