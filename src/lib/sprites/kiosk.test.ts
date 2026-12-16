import { describe, expect, it } from "vitest";
import { KIOSK_KEY, kioskPlaced } from "./kiosk";

describe("kioskPlaced", () => {
  it("is true only with a kiosk.lottery fixture", () => {
    expect(kioskPlaced([{ sprite: "desk.single" }, { sprite: KIOSK_KEY }])).toBe(true);
    expect(kioskPlaced([{ sprite: "jukebox" }])).toBe(false);
    expect(kioskPlaced([])).toBe(false);
  });
});
