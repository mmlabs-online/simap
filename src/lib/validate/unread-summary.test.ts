import { describe, expect, it } from "vitest";
import { parseUnreadSummaryQuery } from "./unread-summary";

const ID = "5555aaaa-5555-4555-8555-55555555bbbb";
const q = (s: string) => parseUnreadSummaryQuery(new URLSearchParams(s));

describe("parseUnreadSummaryQuery", () => {
  it("absent gives null; a canonical uuid gives the value", () => {
    expect(q("")).toEqual({ ok: true, value: { excludeRoom: null } });
    expect(q(`excludeRoom=${ID}`)).toEqual({ ok: true, value: { excludeRoom: ID } });
  });
  it("uppercase, nil, garbage, empty and repeated are invalid", () => {
    for (const s of [
      `excludeRoom=${ID.toUpperCase()}`,
      "excludeRoom=00000000-0000-0000-0000-000000000000",
      "excludeRoom=nope",
      "excludeRoom=",
      `excludeRoom=${ID}&excludeRoom=${ID}`,
    ]) {
      expect(q(s)).toEqual({ ok: false, field: "excludeRoom" });
    }
  });
});
