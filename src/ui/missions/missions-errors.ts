import { apiErrorMessage } from "../copy/api";
import type { MissionField } from "@/lib/points/missions";
import { missionsCopy } from "../copy/missions";
import { formatPoints } from "../points/history-format";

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

/**
 * Where a refusal's text goes. A reload text goes to the tab-level notice only: the refresh may drop the card
 * (closed or gone mission), so a per-card line could vanish with it. An inline text stays on its card.
 */
export function refusalPlacement(action: { kind: "inline" | "reload"; text: string }): {
  card: string | null;
  notice: string | null;
} {
  return action.kind === "reload"
    ? { card: null, notice: action.text }
    : { card: action.text, notice: null };
}

export type FormField = MissionField | "reward";

export type FormErrorAction =
  | { kind: "inline"; text: string; field?: FormField }
  | { kind: "points-off" }
  | { kind: "reload"; text: string };

/** What a refused create or edit does: a field error, a general line, or a reload and close. */
export function formErrorAction(r: {
  code: string;
  field?: MissionField;
  cap?: number;
}): FormErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "invalid_mission":
      return r.field
        ? { kind: "inline", field: r.field, text: missionsCopy.form.errors[r.field] }
        : { kind: "inline", text: apiErrorMessage(r.code) };
    case "invalid_points":
      return { kind: "inline", field: "reward", text: missionsCopy.form.errors.reward };
    case "grant_limit":
      return r.cap === undefined
        ? { kind: "inline", field: "reward", text: apiErrorMessage(r.code) }
        : {
            kind: "inline",
            field: "reward",
            text: missionsCopy.form.errors.overCap(formatPoints(r.cap)),
          };
    case "mission_closed":
      return { kind: "reload", text: missionsCopy.errors.formClosed };
    case "not_found":
      return { kind: "reload", text: missionsCopy.errors.gone };
    case "no_linked_member":
      return { kind: "inline", text: missionsCopy.errors.noLinkedMember };
    case "not_allowed":
      return { kind: "inline", text: missionsCopy.errors.notAllowed };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}

/** What a refused Close does. */
export function closeErrorAction(r: Refusal): MissionErrorAction {
  switch (r.code) {
    case "points_off":
      return { kind: "points-off" };
    case "not_found":
      return { kind: "reload", text: missionsCopy.errors.gone };
    case "not_allowed":
      return { kind: "inline", text: missionsCopy.errors.notAllowed };
    default:
      return { kind: "inline", text: apiErrorMessage(r.code) };
  }
}
