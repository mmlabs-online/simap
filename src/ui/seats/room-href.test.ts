import { describe, expect, it } from "vitest";
import { roomSeatHref } from "./room-href";

describe("roomSeatHref", () => {
  it("returns the bare path without a seat", () => {
    expect(roomSeatHref("/rooms/C302", null)).toBe("/rooms/C302");
  });
  it("adds the seat", () => {
    expect(roomSeatHref("/rooms/C302", "C302-01")).toBe("/rooms/C302?seat=C302-01");
  });
  it("encodes special characters and never produces tab=", () => {
    const href = roomSeatHref("/rooms/C302", "A B&#ệ");
    expect(href).toBe(`/rooms/C302?seat=${encodeURIComponent("A B&#ệ")}`);
    expect(href).not.toContain("tab=");
  });
});
