import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";

export type ErrorAction =
  | { kind: "inline"; text: string; remaining?: number }
  | { kind: "points-off" }
  | { kind: "gone" }
  | { kind: "reload"; text: string };

type Refusal = {
  code: string;
  limit?: "per_grant" | "weekly" | "monthly";
  cap?: number;
  remaining?: number | null;
};

/** What the grant dialog does with a refused grant. */
export function grantErrorAction(r: Refusal): ErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "not_found":
      return { kind: "gone" };
    case "grant_limit": {
      const remaining = typeof r.remaining === "number" ? r.remaining : undefined;
      if (r.limit === "per_grant" && typeof r.cap === "number") {
        return {
          kind: "inline",
          text: pointsCopy.refusals.perGrant(r.cap),
          ...(remaining !== undefined ? { remaining } : {}),
        };
      }
      // "monthly" = the code of a previous server during rollout (D209).
      if (r.limit === "weekly" || r.limit === "monthly") {
        return {
          kind: "inline",
          text: pointsCopy.refusals.weekly(remaining ?? null),
          ...(remaining !== undefined ? { remaining } : {}),
        };
      }
      return { kind: "inline", text: apiErrorMessage(r.code) };
    }
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}

/** What the bulk grant dialog does with a refused grant: nothing was written. */
export function bulkGrantErrorAction(r: Refusal): ErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "grant_limit":
      return r.limit === "per_grant" && typeof r.cap === "number"
        ? { kind: "inline", text: pointsCopy.refusals.perGrant(r.cap) }
        : { kind: "inline", text: apiErrorMessage(r.code) };
    case "bulk_empty":
      return { kind: "inline", text: pointsCopy.bulk.empty };
    case "bulk_too_many":
      return { kind: "inline", text: pointsCopy.bulk.tooMany };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}

/** What the member points dialog does with a refused reversal. */
export function reverseErrorAction(r: Refusal): ErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "already_reversed":
      return { kind: "reload", text: pointsCopy.refusals.alreadyReversed };
    case "not_reversible":
      return { kind: "reload", text: pointsCopy.refusals.notReversible };
    case "not_found":
      return { kind: "reload", text: pointsCopy.refusals.gone };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}
