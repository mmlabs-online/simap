import { describe, expect, it } from "vitest";
import { mapEnabled, panelId, parseRoomTab, roomHref, tabId } from "./room-tabs";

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
    expect(tabId("map")).toBe("room-tab-map");
  });
});

describe("mapEnabled", () => {
  it("is off before Map was opened, on for Map, and stays on after going back", () => {
    expect(mapEnabled(false, "seats")).toBe(false);
    expect(mapEnabled(false, "map")).toBe(true);
    expect(mapEnabled(true, "seats")).toBe(true);
    expect(mapEnabled(true, "map")).toBe(true);
  });
});
