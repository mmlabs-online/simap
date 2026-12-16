import type { AiSettingView } from "@/lib/ai-settings";
import type { SeatView } from "@/lib/sprites/layout";

/**
 * True when a placed seat has an occupant. A "cannot seat" seat reports `cannot` before `occupied`
 * (`seatViewOf`), so `avatarSeed` (the occupant id) is checked too. Unplaced seats are not in the views; the
 * server's 409 `room_occupied` stays the real guard (D113).
 */
export function roomHasOccupant(views: Readonly<Record<string, SeatView>>): boolean {
  return Object.values(views).some(
    (v) => v.avatarSeed !== null || v.state === "occupied" || v.state === "mine",
  );
}

export type AiSettingState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; view: AiSettingView };

/** The org's AI setting is loaded, set up and usable (the Rooms "New room from floor plan" gate). */
export function aiSettingWorking(setting: AiSettingState): boolean {
  return setting.status === "ready" && setting.view.configured && !setting.view.needs_reentry;
}

export type AiDisabledReason =
  | "read_only"
  | "checking"
  | "setting_error"
  | "setting_off"
  | "occupied"
  | "running"
  | "saving"
  | "unsaved";

export type AiButtonState =
  | { kind: "enabled" }
  | { kind: "disabled"; reason: AiDisabledReason; reentry?: true };

/** The "Generate with AI" button: enabled, or the first disabled reason in a fixed order. */
export function aiButtonState(i: {
  readOnly: boolean;
  setting: AiSettingState;
  occupied: boolean;
  running: boolean;
  saving: boolean;
  dirty: boolean;
}): AiButtonState {
  const off = (reason: AiDisabledReason): AiButtonState => ({ kind: "disabled", reason });
  if (i.readOnly) return off("read_only");
  if (i.setting.status === "loading") return off("checking");
  if (i.setting.status === "error") return off("setting_error");
  const { configured, needs_reentry } = i.setting.view;
  if (!configured || needs_reentry) {
    return needs_reentry
      ? { kind: "disabled", reason: "setting_off", reentry: true }
      : off("setting_off");
  }
  if (i.occupied) return off("occupied");
  if (i.running) return off("running");
  if (i.saving) return off("saving");
  if (i.dirty) return off("unsaved");
  return { kind: "enabled" };
}
