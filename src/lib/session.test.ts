import { describe, expect, it } from "vitest";
import { withMaintenance, type Session } from "./session";

const base: Session = { tier: "admin", email: "a@example.invalid", orgId: "o1", orgName: "Org" };

describe("withMaintenance", () => {
  it("on sets the key and off removes it; other fields are kept", () => {
    const on = withMaintenance(base, "o1", true);
    expect(on).toEqual({ ...base, maintenance: true });
    const off = withMaintenance(on, "o1", false);
    expect(off).toEqual(base);
    expect("maintenance" in off).toBe(false);
  });
  it("another org or an unchanged value returns the same object", () => {
    expect(withMaintenance(base, "o2", true)).toBe(base);
    expect(withMaintenance(base, undefined, true)).toBe(base);
    expect(withMaintenance(base, "o1", false)).toBe(base);
    const on: Session = { ...base, maintenance: true };
    expect(withMaintenance(on, "o1", true)).toBe(on);
  });
});
