import { describe, expect, it } from "vitest";
import { decideEmoteRate } from "./emote-rate";

describe("decideEmoteRate", () => {
  it("first emote ok; a second at +1999 ms is refused (retry 1 s); at +2000 ms ok", () => {
    expect(decideEmoteRate([], 1000)).toEqual({ ok: true });
    expect(decideEmoteRate([1000], 2999)).toEqual({ ok: false, retryAfterS: 1 });
    expect(decideEmoteRate([1000], 3000)).toEqual({ ok: true });
  });

  it("retryAfterS rounds the 2 s gap up", () => {
    expect(decideEmoteRate([1000], 1000)).toEqual({ ok: false, retryAfterS: 2 });
  });

  it("10 within 60 s (2 s apart): the 11th is refused until the oldest leaves the window", () => {
    const recent = Array.from({ length: 10 }, (_, i) => i * 2000);
    expect(decideEmoteRate(recent, 20_000)).toEqual({ ok: false, retryAfterS: 40 });
    expect(decideEmoteRate(recent, 59_999)).toEqual({ ok: false, retryAfterS: 1 });
    expect(decideEmoteRate(recent, 60_000)).toEqual({ ok: true });
  });

  it("times older than 60 s and in the future are ignored", () => {
    const old = Array.from({ length: 10 }, (_, i) => i);
    expect(decideEmoteRate(old, 100_000)).toEqual({ ok: true });
    expect(decideEmoteRate([200_000], 100_000)).toEqual({ ok: true });
  });
});
