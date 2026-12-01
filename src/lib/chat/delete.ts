import type { Tier } from "@/lib/tier";
import type { ChatMessageDto } from "./types";

/** Cosmetic check; the server decides (author or Admin, 422 `not_allowed`). A super-admin is tier admin, no member id. */
export function canDelete({
  message,
  ownMemberId,
  tier,
}: {
  message: ChatMessageDto;
  ownMemberId: string | null;
  tier: Tier | null;
}): boolean {
  if (message.deleted) return false;
  if (tier === "admin") return true;
  return ownMemberId !== null && message.author.memberId === ownMemberId;
}

export type DeleteState =
  | { kind: "idle"; focusId: string | null }
  | { kind: "confirming"; id: string }
  | { kind: "deleting"; id: string }
  | { kind: "failed"; id: string; code: string };

export type DeleteAction =
  | { type: "ask"; id: string }
  | { type: "cancel" }
  | { type: "start"; id: string }
  | { type: "done" }
  | { type: "fail"; code: string }
  | { type: "gone"; messages: readonly ChatMessageDto[] }
  | { type: "reset" };

export const DELETE_IDLE: DeleteState = { kind: "idle", focusId: null };

export function deleteReducer(state: DeleteState, a: DeleteAction): DeleteState {
  switch (a.type) {
    case "ask":
      return state.kind === "deleting" ? state : { kind: "confirming", id: a.id };
    case "cancel":
      return state.kind === "idle" || state.kind === "deleting"
        ? state
        : { kind: "idle", focusId: state.id };
    case "start":
      return (state.kind === "confirming" || state.kind === "failed") && state.id === a.id
        ? { kind: "deleting", id: a.id }
        : state;
    case "done":
      return DELETE_IDLE;
    case "fail":
      return state.kind === "deleting" ? { kind: "failed", id: state.id, code: a.code } : state;
    case "gone": {
      if (state.kind === "idle") return state;
      const id = state.id;
      const m = a.messages.find((x) => x.id === id);
      return m === undefined || m.deleted ? DELETE_IDLE : state;
    }
    case "reset":
      return DELETE_IDLE;
  }
}

/** Tap-to-reveal of the Unsend control: tapping the revealed message hides it, another message moves the reveal. */
export function toggleReveal(current: string | null, id: string): string | null {
  return current === id ? null : id;
}
