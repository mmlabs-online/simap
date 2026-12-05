import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import { mergeMessages } from "./merge";
import type { ChatMessageDto } from "./types";

const msg = (id: string, over: Partial<ChatMessageDto> = {}): ChatMessageDto => ({
  id,
  author: {
    memberId: "m1",
    displayName: "An",
    character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
    hasPhoto: false,
    photoVersion: 0,
  },
  createdAt: "2026-12-01T01:00:00.000Z",
  body: `b${id}`,
  deleted: false,
  ...over,
});
const ids = (l: ChatMessageDto[]) => l.map((m) => m.id);

describe("mergeMessages", () => {
  it("appends an after page", () => {
    expect(ids(mergeMessages([msg("1"), msg("2")], [msg("3")]))).toEqual(["1", "2", "3"]);
  });
  it("prepends an older page", () => {
    expect(ids(mergeMessages([msg("5"), msg("6")], [msg("3"), msg("4")]))).toEqual([
      "3",
      "4",
      "5",
      "6",
    ]);
  });
  it("dedups a repeated id", () => {
    expect(ids(mergeMessages([msg("1"), msg("2")], [msg("2"), msg("3")]))).toEqual(["1", "2", "3"]);
  });
  it("sorts by BigInt, not text", () => {
    expect(ids(mergeMessages([msg("9")], [msg("10"), msg("100")]))).toEqual(["9", "10", "100"]);
  });
  it("deletedIds mark loaded messages deleted with a null body", () => {
    const out = mergeMessages([msg("1"), msg("2")], [], ["2"]);
    expect(out[1]).toMatchObject({ id: "2", body: null, deleted: true });
    expect(out[0].deleted).toBe(false);
  });
  it("a deletedIds hit clears body and mentions", () => {
    const m = { memberId: "m2", displayName: "Bo", start: 0, end: 3 };
    const out = mergeMessages([msg("1", { body: "@Bo", mentions: [m] })], [], ["1"]);
    expect(out[0]).toMatchObject({ body: null, deleted: true, mentions: [] });
  });
  it("deletedIds for unknown ids are ignored", () => {
    expect(ids(mergeMessages([msg("1")], [], ["7"]))).toEqual(["1"]);
  });
  it("an incoming non-deleted copy never un-deletes", () => {
    const out = mergeMessages([msg("1", { body: null, deleted: true })], [msg("1")]);
    expect(out[0]).toMatchObject({ deleted: true, body: null });
  });
  it("an incoming deleted copy replaces a live one", () => {
    const out = mergeMessages([msg("1")], [msg("1", { body: null, deleted: true })]);
    expect(out[0].deleted).toBe(true);
  });
  it("empty inputs", () => {
    expect(mergeMessages([], [])).toEqual([]);
    expect(ids(mergeMessages([msg("1")], []))).toEqual(["1"]);
  });
});
