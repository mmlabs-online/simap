import { describe, expect, it } from "vitest";
import { userRoomsRedirectTarget as target } from "./rooms-redirect";

describe("userRoomsRedirectTarget", () => {
  it("rooms index", () => {
    expect(target("/rooms", "")).toBe("/checkin");
    expect(target("/rooms/", "")).toBe("/checkin");
  });
  it("room detail and edit", () => {
    expect(target("/rooms/C302", "")).toBe("/checkin?room=C302");
    expect(target("/rooms/C302/edit", "")).toBe("/checkin?room=C302");
    expect(target("/rooms/C302/", "")).toBe("/checkin?room=C302");
  });
  it("encoding", () => {
    expect(target("/rooms/A%201", "")).toBe("/checkin?room=A%201");
    const code = encodeURIComponent("Phòng Đổi");
    expect(target(`/rooms/${code}`, "")).toBe(`/checkin?room=${code}`);
  });
  it("seat kept", () => {
    expect(target("/rooms/C302", "?seat=C302-01")).toBe("/checkin?room=C302&seat=C302-01");
    expect(target("/rooms/A%201", "?seat=A%201-01")).toBe("/checkin?room=A%201&seat=A%201-01");
    expect(target("/rooms/C302", "")).toBe("/checkin?room=C302");
    expect(target("/rooms/C302", "?seat=")).toBe("/checkin?room=C302");
    expect(target("/rooms/C302", "?tab=map")).toBe("/checkin?room=C302");
    expect(target("/rooms/C302", "?seat=a&seat=b")).toBe("/checkin?room=C302");
    expect(target("/rooms", "?seat=C302-01")).toBe("/checkin");
  });
  it("non-rooms paths", () => {
    for (const p of ["/roomsx", "/checkin", "/devices", "/rooms/a/b", "/"]) {
      expect(target(p, "")).toBeNull();
    }
  });
});
