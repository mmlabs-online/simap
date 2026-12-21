import { describe, expect, it } from "vitest";
import { giftErrorAction } from "./gift-errors";

describe("giftErrorAction", () => {
  it("points_off", () => {
    expect(giftErrorAction({ code: "points_off" }, "An")).toEqual({ kind: "points-off" });
  });
  it("not_enough_points asks for a balance refetch and uses its own text", () => {
    const a = giftErrorAction({ code: "not_enough_points" }, "An");
    expect(a).toEqual({
      kind: "inline",
      text: "You do not have enough cookies. Your balance was refreshed.",
      refetch: true,
    });
    expect(JSON.stringify(a)).not.toContain("this item");
  });
  it.each([
    ["self_gift", "You cannot give cookies to yourself."],
    ["not_found", "An cannot receive cookies right now."],
    ["member_not_assignable", "An cannot receive cookies right now."],
    ["no_linked_member", "Your account has no member profile in this organization."],
    ["invalid_gift_message", "A message can be up to 200 characters on one line."],
    ["invalid_points", "Enter a whole number of cookies, 1 or more."],
  ])("%s", (code, text) => {
    expect(giftErrorAction({ code }, "An")).toEqual({ kind: "inline", text });
  });
  it("an unknown code uses the generic message", () => {
    const a = giftErrorAction({ code: "zzz" }, "An");
    expect(a.kind).toBe("inline");
  });
});
