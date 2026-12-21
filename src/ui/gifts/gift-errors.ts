import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";

const copy = pointsCopy.gift.refusals;

export type GiftErrorAction =
  | { kind: "inline"; text: string; refetch?: true }
  | { kind: "points-off" };

/** What the Gift dialog does with a refused send. */
export function giftErrorAction(r: { code: string }, name: string): GiftErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "not_enough_points":
      return { kind: "inline", text: copy.notEnough, refetch: true };
    case "self_gift":
      return { kind: "inline", text: copy.self };
    case "member_not_assignable":
    case "not_found":
      return { kind: "inline", text: copy.gone(name) };
    case "no_linked_member":
      return { kind: "inline", text: copy.noMember };
    case "invalid_gift_message":
      return { kind: "inline", text: copy.messageInvalid };
    case "invalid_points":
      return { kind: "inline", text: copy.amountInvalid };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}
