import { describe, expect, it } from "vitest";
import {
  emoteMembers,
  emoteSeats,
  fromSnapshot,
  liveEmotes,
  mergeEmote,
  nextEmoteExpiry,
  type EmoteDto,
} from "./emotes";

const dto = (memberId: string, emote: EmoteDto["emote"], seq: number, remainingMs = 5000) => ({
  memberId,
  emote,
  seq,
  remainingMs,
});

describe("client expiry", () => {
  it("fromSnapshot sets expiresAt = receivedAt + remainingMs; liveEmotes drops at exactly expiresAt", () => {
    const l = fromSnapshot([dto("a", "wave", 1, 3000)], 1000);
    expect(l.a).toEqual({ emote: "wave", seq: 1, expiresAt: 4000 });
    expect(liveEmotes(l, 3999)).toBe(l);
    expect(liveEmotes(l, 4000)).toEqual({});
  });

  it("nextEmoteExpiry is null when empty, else the earliest", () => {
    expect(nextEmoteExpiry({})).toBeNull();
    const l = fromSnapshot([dto("a", "wave", 1, 3000), dto("b", "heart", 2, 1000)], 0);
    expect(nextEmoteExpiry(l)).toBe(1000);
  });
});

describe("replacement and seats", () => {
  it("mergeEmote replaces the member's entry; an older seq does not", () => {
    const l = mergeEmote({}, dto("a", "wave", 1), 0);
    const n = mergeEmote(l, dto("a", "heart", 2), 100);
    expect(n.a).toEqual({ emote: "heart", seq: 2, expiresAt: 5100 });
    expect(mergeEmote(n, dto("a", "wave", 1), 200)).toBe(n);
  });

  it("emoteSeats maps only present members at a seat of the room", () => {
    const l = fromSnapshot([dto("a", "wave", 1), dto("b", "heart", 2), dto("c", "laugh", 3)], 0);
    const members = [
      { memberId: "a", seatId: "s1" },
      { memberId: "b", seatId: "other" },
    ];
    expect(emoteSeats(l, members, new Set(["s1"]), 10)).toEqual({
      s1: { emote: "wave", seq: 1, startedAt: 0 },
    });
    expect(emoteSeats(l, members, new Set(["s1"]), 5000)).toEqual({});
  });

  it("emoteMembers: keyed by member id; a seatless member keeps their emote; expired dropped; not in drawn dropped", () => {
    const l = fromSnapshot([dto("a", "wave", 1), dto("b", "heart", 2), dto("c", "laugh", 3)], 0);
    expect(emoteMembers(l, new Set(["a", "b"]), 10)).toEqual({
      a: { emote: "wave", seq: 1, startedAt: 0 },
      b: { emote: "heart", seq: 2, startedAt: 0 },
    });
    expect(emoteMembers(l, new Set(["a"]), 5000)).toEqual({});
  });
});
