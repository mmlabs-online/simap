import { describe, expect, it } from "vitest";
import { decideSit, sitKey, takenSitKeys } from "./sit-spots";

const e = (memberId: string, x: number, y: number, sit = true) => ({ memberId, x, y, sit });
const fresh = () => false;
const probe = { x: 2, y: 3, memberId: "me" };

describe("decideSit", () => {
  it("a free spot is ok", () => {
    expect(decideSit([], probe, fresh)).toEqual({ ok: true, clear: [] });
  });
  it("a spot held by another active member is refused", () => {
    expect(decideSit([e("a", 2, 3)], probe, fresh)).toEqual({ ok: false });
  });
  it("a spot held by the caller is ok (second tab)", () => {
    expect(decideSit([e("me", 2, 3)], probe, fresh)).toEqual({ ok: true, clear: [] });
  });
  it("a stale holder does not block and is listed for clearing", () => {
    expect(decideSit([e("a", 2, 3)], probe, (x) => x.memberId === "a")).toEqual({
      ok: true,
      clear: ["a"],
    });
  });
  it("a standing member on the tile never blocks", () => {
    expect(decideSit([e("a", 2, 3, false)], probe, fresh)).toEqual({ ok: true, clear: [] });
  });
  it("two spots are independent", () => {
    expect(decideSit([e("a", 4, 3)], probe, fresh)).toEqual({ ok: true, clear: [] });
    expect(decideSit([e("a", 2, 3), e("b", 4, 3)], { ...probe, x: 4 }, fresh)).toEqual({
      ok: false,
    });
  });
  it("sitKey matches the grid key", () => {
    expect(sitKey(2, 3)).toBe("2,3");
  });

  it("takenSitKeys lists only sitting targets", () => {
    expect(
      takenSitKeys([
        { x: 1, y: 2, sit: true },
        { x: 3, y: 4, sit: false },
      ]),
    ).toEqual(new Set(["1,2"]));
  });
});
