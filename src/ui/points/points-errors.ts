import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { formatPoints } from "./history-format";

export type ErrorAction =
  | { kind: "inline"; text: string; remaining?: number }
  | { kind: "points-off" }
  | { kind: "gone" }
  | { kind: "reload"; text: string };

type Refusal = {
  code: string;
  limit?: "per_grant" | "monthly";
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
          text: pointsCopy.refusals.perGrant(formatPoints(r.cap)),
          ...(remaining !== undefined ? { remaining } : {}),
        };
      }
      if (r.limit === "monthly") {
        return {
          kind: "inline",
          text: pointsCopy.refusals.monthly(
            remaining === undefined ? null : formatPoints(remaining),
          ),
          ...(remaining !== undefined ? { remaining } : {}),
        };
      }
      return { kind: "inline", text: apiErrorMessage(r.code) };
    }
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
