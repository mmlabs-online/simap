/** Message types between the service worker and the check-in page (public/sw.js repeats both strings; service-worker.test.ts guards them). */
export const PRESENCE_REQUEST = "simap:presence-request";
export const PRESENCE_REPLY = "simap:presence";

export type PresenceState = { roomId: string | null; chatOpen: boolean; visible: boolean };
export type PresenceReply = { type: typeof PRESENCE_REPLY } & PresenceState;

/** The page's answer to the worker's presence request, or null when `data` is not that request. */
export function presenceReply(data: unknown, state: PresenceState): PresenceReply | null {
  if (data === null || typeof data !== "object") return null;
  if ((data as { type?: unknown }).type !== PRESENCE_REQUEST) return null;
  return {
    type: PRESENCE_REPLY,
    roomId: state.roomId,
    chatOpen: state.chatOpen,
    visible: state.visible,
  };
}

/** True when the room's chat is on screen: the Chat tab, no welcome card, and a room view (the side panel exists only then). */
export function chatOnScreen(i: { tab: string; popupOpen: boolean; roomView: boolean }): boolean {
  return i.tab === "chat" && !i.popupOpen && i.roomView;
}
