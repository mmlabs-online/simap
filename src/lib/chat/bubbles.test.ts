import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import {
  applyArrival,
  BUBBLE_MS,
  bubbleMembers,
  bubbleSeats,
  bubbleText,
  liveBubbles,
  nextExpiry,
} from "./bubbles";
import type { ChatMessageDto } from "./types";

const msg = (memberId: string, body: string | null, deleted = false): ChatMessageDto => ({
  id: `${memberId}-${body}`,
  author: {
    memberId,
    displayName: memberId,
    character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
    hasPhoto: false,
    photoVersion: 0,
  },
  createdAt: "2026-12-01T00:00:00Z",
  body,
  deleted,
});

describe("bubbleText", () => {
  it("cuts at 40 code points and adds an ellipsis", () => {
    expect(bubbleText("a".repeat(41))).toBe(`${"a".repeat(40)}…`);
  });
  it("keeps exactly 40 unchanged", () => {
    expect(bubbleText("a".repeat(40))).toBe("a".repeat(40));
  });
  it("handles Vietnamese diacritics (NFC and NFD) and emoji without splitting", () => {
    const nfd = "Nguyễn".normalize("NFD");
    expect(bubbleText(nfd)).toBe("Nguyễn".normalize("NFC"));
    const long = `${"ế".repeat(39)}😀😀`;
    const out = bubbleText(long);
    expect(out).toBe(`${"ế".repeat(39)}😀…`);
    expect(Array.from(out)).toHaveLength(41);
  });
  it("collapses newlines and trims", () => {
    expect(bubbleText("  hi\n\nthere \n")).toBe("hi there");
  });
});

describe("applyArrival", () => {
  it("one bubble per member, newest wins, expiry restarts", () => {
    const first = applyArrival({}, [msg("a", "one"), msg("b", "two")], 1000);
    expect(Object.keys(first).sort()).toEqual(["a", "b"]);
    const second = applyArrival(first, [msg("a", "x"), msg("a", "newest")], 3000);
    expect(second.a).toEqual({ text: "newest", image: false, expiresAt: 3000 + BUBBLE_MS });
    expect(second.b).toEqual(first.b);
  });
  it("ignores deleted messages and null bodies", () => {
    expect(applyArrival({}, [msg("a", "x", true), msg("b", null), msg("c", "  ")], 0)).toEqual({});
  });
});

describe("liveBubbles", () => {
  it("drops expired entries at exactly expiresAt", () => {
    const b = applyArrival({}, [msg("a", "hi")], 0);
    expect(liveBubbles(b, BUBBLE_MS - 1)).toBe(b);
    expect(liveBubbles(b, BUBBLE_MS)).toEqual({});
    expect(nextExpiry(b)).toBe(BUBBLE_MS);
    expect(nextExpiry({})).toBeNull();
  });
});

describe("bubbleMembers", () => {
  it("keyed by member id; a seatless member keeps their bubble; expired dropped; not in drawn dropped", () => {
    const b = applyArrival({}, [msg("a", "hi"), msg("lobby", "yo"), msg("gone", "no")], 0);
    expect(bubbleMembers(b, new Set(["a", "lobby"]), 100)).toEqual({
      a: { text: "hi", image: false },
      lobby: { text: "yo", image: false },
    });
    expect(bubbleMembers(b, new Set(["a"]), BUBBLE_MS)).toEqual({});
  });
});

describe("bubbleSeats", () => {
  it("maps present members to their seat, skips absent members and expired bubbles", () => {
    const b = applyArrival({}, [msg("a", "hi"), msg("gone", "yo")], 0);
    const members = [{ memberId: "a", seatId: "s1" }];
    const seats = new Set(["s1", "s2"]);
    expect(bubbleSeats(b, members, seats, 100)).toEqual({ s1: { text: "hi", image: false } });
    expect(bubbleSeats(b, [], seats, 100)).toEqual({});
    expect(bubbleSeats(b, members, new Set(["s2"]), 100)).toEqual({});
    expect(bubbleSeats(b, members, seats, BUBBLE_MS)).toEqual({});
  });
});

describe("image bubbles", () => {
  const img = (memberId: string, deleted = false): ChatMessageDto => ({
    ...msg(memberId, deleted ? null : "", deleted),
    image: deleted ? null : { width: 10, height: 10 },
  });
  it("an image message gives {text:'', image:true}", () => {
    const b = applyArrival({}, [img("a")], 0);
    expect(b.a).toEqual({ text: "", image: true, expiresAt: BUBBLE_MS });
    expect(bubbleSeats(b, [{ memberId: "a", seatId: "s1" }], new Set(["s1"]), 1)).toEqual({
      s1: { text: "", image: true },
    });
  });
  it("a deleted image gives no bubble", () => {
    expect(applyArrival({}, [img("a", true)], 0)).toEqual({});
  });
  it("a newer text replaces an image bubble and the reverse", () => {
    const b = applyArrival({}, [img("a"), msg("a", "hi")], 0);
    expect(b.a).toMatchObject({ text: "hi", image: false });
    expect(applyArrival(b, [img("a")], 1).a).toMatchObject({ text: "", image: true });
  });
});

describe("own post bubble (D101)", () => {
  it("the poster's own message shows over their own seat while present, like anyone's", () => {
    const now = 1_000;
    const own = applyArrival({}, [msg("me", "lunch?")], now);
    const seats = new Set(["s-me", "s-other"]);
    expect(bubbleSeats(own, [{ memberId: "me", seatId: "s-me" }], seats, now)).toEqual({
      "s-me": { text: "lunch?", image: false },
    });
    // Not present on the map: no bubble.
    expect(bubbleSeats(own, [], seats, now)).toEqual({});
  });
});
