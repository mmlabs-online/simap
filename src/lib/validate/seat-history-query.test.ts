import { describe, expect, it } from "vitest";
import { parseSeatHistoryQuery } from "./seat-history-query";

const P = (s: string) => new URLSearchParams(s);
const ROOM = "3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b";

describe("parseSeatHistoryQuery", () => {
  it("accepts 30, 90 and 365 with and without room", () => {
    for (const r of [30, 90, 365]) {
      expect(parseSeatHistoryQuery(P(`range=${r}`))).toEqual({ ok: true, value: { range: r } });
      expect(parseSeatHistoryQuery(P(`range=${r}&room=${ROOM}`))).toEqual({
        ok: true,
        value: { range: r, roomId: ROOM },
      });
    }
  });

  it("refuses other ranges, missing or repeated params and a non-canonical uuid", () => {
    const bad = [
      "range=7",
      "range=030",
      "range=%2030",
      "range=",
      "",
      "room=" + ROOM,
      "range=30&range=90",
      `range=30&room=${ROOM}&room=${ROOM}`,
      "range=30&room=nope",
      `range=30&room=${ROOM.toUpperCase()}`,
    ];
    for (const q of bad) expect(parseSeatHistoryQuery(P(q)).ok, q).toBe(false);
    expect(parseSeatHistoryQuery(P("range=30&room=nope"))).toEqual({ ok: false, field: "room" });
  });
});
