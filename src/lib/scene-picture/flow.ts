/** The states of taking a scene picture (PRE-17) and what cancels it, as a pure reducer. */

export const COUNTDOWN_FROM = 3;

export type Flow =
  | { kind: "idle" }
  /** `place`: the key of the own place when the countdown started (`ownPlaceKey`). */
  | { kind: "countdown"; step: number; place: string }
  | {
      kind: "preview";
      /** The picture is taken; the white flash still shows and the dialog is not open yet. */
      flash: boolean;
      status: "making" | "ready" | "failed";
      names: boolean;
      copy: "none" | "copied" | "failed";
    };

export type FlowState = { flow: Flow; place: string | null };

export const IDLE: FlowState = { flow: { kind: "idle" }, place: null };

export type FlowEvent =
  | { type: "place"; place: string | null }
  /** Take photo, or Retake from the preview. */
  | { type: "start" }
  | { type: "tick" }
  | { type: "flashed" }
  /** The Cancel control or Esc. */
  | { type: "cancel" }
  | { type: "hidden" }
  | { type: "made" }
  | { type: "failed" }
  | { type: "retry" }
  | { type: "names"; on: boolean }
  | { type: "copied"; ok: boolean }
  | { type: "close" };

export function flowReducer(s: FlowState, e: FlowEvent): FlowState {
  const { flow, place } = s;
  const to = (next: Flow): FlowState => ({ flow: next, place });
  const idle = () => to({ kind: "idle" });
  if (e.type === "place") {
    if (e.place === place) return s;
    // A lost or changed place ends a countdown; a taken picture stays.
    const lost = flow.kind === "countdown" && e.place !== flow.place;
    return { flow: lost ? { kind: "idle" } : flow, place: e.place };
  }
  if (e.type === "start") {
    const open = flow.kind === "idle" || (flow.kind === "preview" && !flow.flash);
    return open && place !== null ? to({ kind: "countdown", step: COUNTDOWN_FROM, place }) : s;
  }
  if (flow.kind === "countdown") {
    if (e.type === "cancel" || e.type === "hidden") return idle();
    if (e.type !== "tick") return s;
    return flow.step > 1
      ? to({ ...flow, step: flow.step - 1 })
      : to({ kind: "preview", flash: true, status: "making", names: false, copy: "none" });
  }
  if (flow.kind !== "preview") return s;
  switch (e.type) {
    case "flashed":
      return flow.flash ? to({ ...flow, flash: false }) : s;
    case "cancel":
      return flow.flash ? idle() : s;
    case "close":
      return idle();
    case "made":
      return to({ ...flow, status: "ready" });
    case "failed":
      return to({ ...flow, status: "failed" });
    case "retry":
      return flow.status === "failed" ? to({ ...flow, status: "making" }) : s;
    case "names":
      return to({ ...flow, names: e.on, copy: "none" });
    case "copied":
      return to({ ...flow, copy: e.ok ? "copied" : "failed" });
    default:
      return s;
  }
}
