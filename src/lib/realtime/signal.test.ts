import { describe, expect, it } from "vitest";
import {
  buildMemberSignal,
  buildRoomSignal,
  MEMBER_EVENTS_CHANNEL,
  memberKindOf,
  ROOM_EVENTS_CHANNEL,
} from "./signal";

describe("buildRoomSignal", () => {
  it("builds {org, room, kind} only", () => {
    const text = buildRoomSignal("o", "r", "presence");
    expect(Object.keys(JSON.parse(text))).toEqual(["org", "room", "kind"]);
    expect(JSON.parse(text)).toEqual({ org: "o", room: "r", kind: "presence" });
    expect(JSON.parse(buildRoomSignal("o", "r", "chat")).kind).toBe("chat");
  });

  it("accepts positions: exactly {org, room, kind}", () => {
    expect(JSON.parse(buildRoomSignal("o", "r", "positions"))).toEqual({
      org: "o",
      room: "r",
      kind: "positions",
    });
  });

  it("accepts music: exactly {org, room, kind}", () => {
    expect(Object.keys(JSON.parse(buildRoomSignal("o", "r", "music")))).toEqual([
      "org",
      "room",
      "kind",
    ]);
    expect(JSON.parse(buildRoomSignal("o", "r", "music")).kind).toBe("music");
  });

  it("accepts lottery: exactly {org, room, kind}", () => {
    expect(JSON.parse(buildRoomSignal("o", "r", "lottery"))).toEqual({
      org: "o",
      room: "r",
      kind: "lottery",
    });
  });

  it("accepts emotes: exactly {org, room, kind}", () => {
    expect(JSON.parse(buildRoomSignal("o", "r", "emotes"))).toEqual({
      org: "o",
      room: "r",
      kind: "emotes",
    });
  });

  it("accepts battle: exactly {org, room, kind}", () => {
    expect(JSON.parse(buildRoomSignal("o", "r", "battle"))).toEqual({
      org: "o",
      room: "r",
      kind: "battle",
    });
  });

  it("accepts xidach: exactly {org, room, kind}", () => {
    expect(JSON.parse(buildRoomSignal("o", "r", "xidach"))).toEqual({
      org: "o",
      room: "r",
      kind: "xidach",
    });
  });

  it("accepts tug: exactly {org, room, kind}", () => {
    expect(JSON.parse(buildRoomSignal("o", "r", "tug"))).toEqual({
      org: "o",
      room: "r",
      kind: "tug",
    });
  });

  it("rejects an unknown kind", () => {
    expect(() => buildRoomSignal("o", "r", "other" as never)).toThrow(RangeError);
  });

  it("uses a fixed channel name", () => {
    expect(ROOM_EVENTS_CHANNEL).toBe("simap_room_events");
  });
});

describe("buildMemberSignal", () => {
  it("builds {org, member, kind} only", () => {
    const text = buildMemberSignal("o", "m", "notification");
    expect(Object.keys(JSON.parse(text))).toEqual(["org", "member", "kind"]);
    expect(JSON.parse(text)).toEqual({ org: "o", member: "m", kind: "notification" });
  });

  it("rejects an unknown kind", () => {
    expect(() => buildMemberSignal("o", "m", "chat" as never)).toThrow(RangeError);
  });

  it("uses its own channel; the room channel is unchanged", () => {
    expect(MEMBER_EVENTS_CHANNEL).toBe("simap_member_events");
    expect(ROOM_EVENTS_CHANNEL).toBe("simap_room_events");
    expect(JSON.parse(buildRoomSignal("o", "r", "chat"))).toEqual({
      org: "o",
      room: "r",
      kind: "chat",
    });
  });
});

describe("memberKindOf", () => {
  it("accepts notification only; other kinds, non-JSON, null -> null", () => {
    expect(memberKindOf('{"kind":"notification"}')).toBe("notification");
    expect(memberKindOf('{"kind":"presence"}')).toBeNull();
    expect(memberKindOf('{"kind":1}')).toBeNull();
    expect(memberKindOf("{}")).toBeNull();
    expect(memberKindOf("not json")).toBeNull();
    expect(memberKindOf("null")).toBeNull();
  });
});
