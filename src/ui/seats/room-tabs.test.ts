import { describe, expect, it } from "vitest";
import { panelId, parseRoomTab, roomHref, tabId } from "./room-tabs";

describe("parseRoomTab", () => {
  it("defaults to seats for none, unknown, duplicate", () => {
    expect(parseRoomTab([])).toBe("seats");
    expect(parseRoomTab(["MAP"])).toBe("seats");
    expect(parseRoomTab(["map", "seats"])).toBe("seats");
  });
  it("returns map for a single map, seats for a single seats", () => {
    expect(parseRoomTab(["map"])).toBe("map");
    expect(parseRoomTab(["seats"])).toBe("seats");
  });
});

describe("roomHref", () => {
  it("keeps tab and seat, omits the default tab, encodes the seat", () => {
    expect(roomHref("/rooms/C302", { tab: "seats", seat: null })).toBe("/rooms/C302");
    expect(roomHref("/rooms/C302", { tab: "map", seat: null })).toBe("/rooms/C302?tab=map");
    expect(roomHref("/rooms/C302", { tab: "seats", seat: "A B" })).toBe("/rooms/C302?seat=A%20B");
    expect(roomHref("/rooms/C302", { tab: "map", seat: "C302-01" })).toBe(
      "/rooms/C302?tab=map&seat=C302-01",
    );
  });
  it("ids pair per tab", () => {
    expect(tabId("map")).not.toBe(panelId("map"));
  });
});
