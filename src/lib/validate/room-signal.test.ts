import { describe, expect, it } from "vitest";
import { buildRoomSignal } from "@/lib/realtime/signal";
import { parseRoomSignal } from "./room-signal";

const O = "aaaaaaaa-1111-4111-8111-111111111111";
const R = "22222222-2222-4222-8222-222222222222";

describe("parseRoomSignal", () => {
  it("accepts a valid payload", () => {
    expect(parseRoomSignal(buildRoomSignal(O, R, "chat"))).toEqual({
      org: O,
      room: R,
      kind: "chat",
    });
  });

  it("accepts kind positions", () => {
    expect(parseRoomSignal(buildRoomSignal(O, R, "positions"))?.kind).toBe("positions");
  });

  it("parses an emotes payload", () => {
    expect(parseRoomSignal(buildRoomSignal(O, R, "emotes"))?.kind).toBe("emotes");
  });

  it("parses a battle payload of exactly {org, room, kind}", () => {
    const text = buildRoomSignal(O, R, "battle");
    expect(Object.keys(JSON.parse(text))).toEqual(["org", "room", "kind"]);
    expect(parseRoomSignal(text)).toEqual({ org: O, room: R, kind: "battle" });
  });

  it("parses a xidach payload of exactly {org, room, kind}", () => {
    const text = buildRoomSignal(O, R, "xidach");
    expect(Object.keys(JSON.parse(text))).toEqual(["org", "room", "kind"]);
    expect(parseRoomSignal(text)).toEqual({ org: O, room: R, kind: "xidach" });
  });

  it("parses a tug payload of exactly {org, room, kind}", () => {
    const text = buildRoomSignal(O, R, "tug");
    expect(Object.keys(JSON.parse(text))).toEqual(["org", "room", "kind"]);
    expect(parseRoomSignal(text)).toEqual({ org: O, room: R, kind: "tug" });
  });

  it("parses a music payload", () => {
    expect(parseRoomSignal(buildRoomSignal(O, R, "music"))?.kind).toBe("music");
  });

  it("rejects non-canonical uuids, unknown kinds, extra or missing keys", () => {
    expect(
      parseRoomSignal(JSON.stringify({ org: O.toUpperCase(), room: R, kind: "chat" })),
    ).toBeNull();
    expect(parseRoomSignal(JSON.stringify({ org: "x", room: R, kind: "chat" }))).toBeNull();
    expect(parseRoomSignal(JSON.stringify({ org: O, room: R, kind: "other" }))).toBeNull();
    expect(parseRoomSignal(JSON.stringify({ org: O, room: R, kind: "chat", x: 1 }))).toBeNull();
    expect(parseRoomSignal(JSON.stringify({ org: O, room: R }))).toBeNull();
  });

  it("rejects non-JSON, non-objects, non-strings and oversized text", () => {
    expect(parseRoomSignal("nope")).toBeNull();
    expect(parseRoomSignal("[]")).toBeNull();
    expect(parseRoomSignal("null")).toBeNull();
    expect(parseRoomSignal(undefined)).toBeNull();
    expect(parseRoomSignal(" ".repeat(600) + buildRoomSignal(O, R, "chat"))).toBeNull();
  });
});
