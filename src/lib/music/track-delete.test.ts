import { describe, expect, it } from "vitest";
import { trackDeleteDecision } from "./track-delete";

const ME = "2222222a-2222-4222-8222-22222222222b";
const OTHER = "33333333-3333-4333-8333-333333333333";
const admin = { sub: ME, isAdmin: true };
const user = { sub: ME, isAdmin: false };

describe("trackDeleteDecision", () => {
  it("null row is not_found", () => {
    expect(trackDeleteDecision(null, admin)).toBe("not_found");
    expect(trackDeleteDecision(null, user)).toBe("not_found");
  });
  it("Admin: live -> delete, tombstone -> repeat (own or not)", () => {
    expect(trackDeleteDecision({ deleted: false, uploadedBy: OTHER }, admin)).toBe("delete");
    expect(trackDeleteDecision({ deleted: true, uploadedBy: OTHER }, admin)).toBe("repeat");
    expect(trackDeleteDecision({ deleted: true, uploadedBy: ME }, admin)).toBe("repeat");
  });
  it("uploader (non-Admin): live -> delete, tombstone -> repeat", () => {
    expect(trackDeleteDecision({ deleted: false, uploadedBy: ME }, user)).toBe("delete");
    expect(trackDeleteDecision({ deleted: true, uploadedBy: ME }, user)).toBe("repeat");
  });
  it("non-Admin non-owner: live -> not_allowed, tombstone -> not_found", () => {
    expect(trackDeleteDecision({ deleted: false, uploadedBy: OTHER }, user)).toBe("not_allowed");
    expect(trackDeleteDecision({ deleted: true, uploadedBy: OTHER }, user)).toBe("not_found");
  });
  it("sub comparison is exact (case-differing or empty sub is not the owner)", () => {
    const row = { deleted: false, uploadedBy: ME };
    expect(trackDeleteDecision(row, { sub: ME.toUpperCase(), isAdmin: false })).toBe("not_allowed");
    expect(trackDeleteDecision(row, { sub: "", isAdmin: false })).toBe("not_allowed");
  });
});
