import { describe, expect, it } from "vitest";
import { buildMemberSignal } from "@/lib/realtime/signal";
import { parseMemberSignal } from "./member-signal";

const O = "aaaaaaaa-1111-4111-8111-111111111111";
const M = "abcdefab-2222-4222-8222-222222222222";

describe("parseMemberSignal", () => {
  it("accepts exactly {org, member, kind} built by buildMemberSignal", () => {
    expect(parseMemberSignal(buildMemberSignal(O, M, "notification"))).toEqual({
      org: O,
      member: M,
      kind: "notification",
    });
  });

  it("rejects extra or missing keys, room payloads, bad ids and unknown kinds", () => {
    const j = JSON.stringify;
    expect(parseMemberSignal(j({ org: O, member: M, kind: "notification", x: 1 }))).toBeNull();
    expect(parseMemberSignal(j({ org: O, member: M }))).toBeNull();
    expect(parseMemberSignal(j({ org: O, room: M, kind: "chat" }))).toBeNull();
    expect(parseMemberSignal(j({ org: "x", member: M, kind: "notification" }))).toBeNull();
    expect(
      parseMemberSignal(j({ org: O, member: M.toUpperCase(), kind: "notification" })),
    ).toBeNull();
    expect(parseMemberSignal(j({ org: O, member: M, kind: "presence" }))).toBeNull();
  });

  it("rejects non-JSON, non-objects, non-strings and oversized text", () => {
    expect(parseMemberSignal("nope")).toBeNull();
    expect(parseMemberSignal("[]")).toBeNull();
    expect(parseMemberSignal("null")).toBeNull();
    expect(parseMemberSignal(5)).toBeNull();
    expect(parseMemberSignal(" ".repeat(513))).toBeNull();
  });
});
