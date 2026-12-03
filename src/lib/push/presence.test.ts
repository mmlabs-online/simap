import { describe, expect, it } from "vitest";
import { chatOnScreen, PRESENCE_REPLY, PRESENCE_REQUEST, presenceReply } from "./presence";

const state = { roomId: "r1", chatOpen: true, visible: true };

describe("presenceReply", () => {
  it("answers the request with roomId, chatOpen, visible", () => {
    expect(presenceReply({ type: PRESENCE_REQUEST }, state)).toEqual({
      type: PRESENCE_REPLY,
      ...state,
    });
  });
  it("passes a null roomId through", () => {
    expect(
      presenceReply({ type: PRESENCE_REQUEST }, { ...state, roomId: null })?.roomId,
    ).toBeNull();
  });
  it("is null for other messages", () => {
    for (const d of [{ type: "simap:open-room" }, null, "x", {}, undefined]) {
      expect(presenceReply(d, state)).toBeNull();
    }
  });
});

describe("chatOnScreen", () => {
  it("is true only for the chat tab, no welcome card, room view", () => {
    expect(chatOnScreen({ tab: "chat", popupOpen: false, roomView: true })).toBe(true);
    expect(chatOnScreen({ tab: "online", popupOpen: false, roomView: true })).toBe(false);
    expect(chatOnScreen({ tab: "chat", popupOpen: true, roomView: true })).toBe(false);
    expect(chatOnScreen({ tab: "chat", popupOpen: false, roomView: false })).toBe(false);
  });
});
