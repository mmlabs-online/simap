import { describe, expect, it } from "vitest";
import type { Session } from "@/lib/session";
import { canViewSeatUsage } from "./SeatUsageCard";

const s = (tier: Session["tier"]): Session => ({ tier, email: "a@b.c" });

describe("canViewSeatUsage", () => {
  it("user/null false, manager/admin true", () => {
    expect(canViewSeatUsage(null)).toBe(false);
    expect(canViewSeatUsage(s("user"))).toBe(false);
    expect(canViewSeatUsage(s("manager"))).toBe(true);
    expect(canViewSeatUsage(s("admin"))).toBe(true);
  });
});
