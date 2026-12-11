import { describe, expect, it } from "vitest";
import { canThank } from "./can-thank";

const base = { pointsOn: true, viewerId: "a", recipientId: "b" };

describe("canThank", () => {
  it("is true for an active other member with points on", () => {
    expect(canThank({ ...base, recipientActive: true })).toBe(true);
  });
  it("is false when points are off", () => {
    expect(canThank({ ...base, pointsOn: false })).toBe(false);
  });
  it("is false when the viewer is unknown or has no member row", () => {
    expect(canThank({ ...base, viewerId: null })).toBe(false);
  });
  it("is false for the viewer themself", () => {
    expect(canThank({ ...base, recipientId: "a" })).toBe(false);
  });
  it("is false for an inactive recipient", () => {
    expect(canThank({ ...base, recipientActive: false })).toBe(false);
  });
  it("counts an omitted recipientActive as active", () => {
    expect(canThank(base)).toBe(true);
  });
});
