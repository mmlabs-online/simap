import { describe, expect, it } from "vitest";
import { buildRoomSignal, ROOM_EVENTS_CHANNEL } from "./signal";

describe("buildRoomSignal", () => {
  it("builds {org, room, kind} only", () => {
    const text = buildRoomSignal("o", "r", "presence");
    expect(Object.keys(JSON.parse(text))).toEqual(["org", "room", "kind"]);
    expect(JSON.parse(text)).toEqual({ org: "o", room: "r", kind: "presence" });
    expect(JSON.parse(buildRoomSignal("o", "r", "chat")).kind).toBe("chat");
  });

  it("rejects an unknown kind", () => {
    expect(() => buildRoomSignal("o", "r", "other" as never)).toThrow(RangeError);
  });

  it("uses a fixed channel name", () => {
    expect(ROOM_EVENTS_CHANNEL).toBe("simap_room_events");
  });
});
