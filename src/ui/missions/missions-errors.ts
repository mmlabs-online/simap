import { apiErrorMessage } from "../copy/api";
import { missionsCopy } from "../copy/missions";

export type MissionErrorAction =
  | { kind: "inline"; text: string }
  | { kind: "points-off" }
  | { kind: "reload"; text: string };

type Refusal = { code: string };

/** What the Open tab does with a refused Done. The server's answer wins over what the card showed. */
export function claimErrorAction(r: Refusal): MissionErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "mission_closed":
      return { kind: "reload", text: missionsCopy.errors.claimReload };
    case "already_claimed":
      return { kind: "reload", text: missionsCopy.errors.alreadyClaimed };
    case "not_found":
      return { kind: "reload", text: missionsCopy.errors.gone };
    case "own_mission":
      return { kind: "inline", text: missionsCopy.errors.ownMission };
    case "no_linked_member":
      return { kind: "inline", text: missionsCopy.errors.noLinkedMember };
    case "member_not_assignable":
      return { kind: "inline", text: missionsCopy.errors.notAssignable };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}

/** What a refused Withdraw does. */
export function withdrawErrorAction(r: Refusal): MissionErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "claim_not_pending":
      return { kind: "reload", text: missionsCopy.errors.claimDecided };
    case "not_found":
      return { kind: "reload", text: missionsCopy.errors.gone };
    case "no_linked_member":
      return { kind: "inline", text: missionsCopy.errors.noLinkedMember };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}
