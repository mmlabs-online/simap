import { apiErrorMessage } from "../copy/api";
import { kudosCopy } from "../copy/kudos";

export type KudosErrorAction =
  | { kind: "inline"; text: string; remaining?: number }
  | { kind: "points-off" };

type Refusal = { code: string; cap?: number; remaining?: number | null };

/** What the Thanks dialog does with a refused send. */
export function kudosErrorAction(r: Refusal, name: string): KudosErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "kudos_budget":
      return { kind: "inline", text: kudosCopy.refusals.budget, remaining: 0 };
    case "self_kudos":
      return { kind: "inline", text: kudosCopy.refusals.self };
    case "kudos_pair_limit":
      return {
        kind: "inline",
        text: kudosCopy.refusals.pair(name, typeof r.cap === "number" ? r.cap : null),
      };
    case "member_not_assignable":
    case "not_found":
      return { kind: "inline", text: kudosCopy.refusals.gone(name) };
    case "no_linked_member":
      return { kind: "inline", text: kudosCopy.refusals.noMember };
    case "invalid_reason":
      return { kind: "inline", text: kudosCopy.refusals.reasonInvalid };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}
