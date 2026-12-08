import { describe, expect, it } from "vitest";
import type { UpstreamMember } from "@/lib/validate/org-members";
import { decideAdminTarget } from "./admin-guard";

const SUB = "11111111-1111-4111-8111-111111111111";
const up = (tier: UpstreamMember["tier"]): UpstreamMember[] => [
  { sub: SUB, email: "a@example.com", displayName: "A", status: "active", tier },
];
const decide = (actorTier: "user" | "manager" | "admin", upstream: UpstreamMember[]) =>
  decideAdminTarget({ actorTier, targetSub: SUB, upstream });

describe("decideAdminTarget", () => {
  it("Manager + Admin target -> refuse", () => {
    expect(decide("manager", up("admin"))).toBe("refuse");
  });
  it("Admin actor + Admin target -> allow", () => {
    expect(decide("admin", up("admin"))).toBe("allow");
  });
  it("Manager + Manager/User/unknown-sub target -> allow", () => {
    expect(decide("manager", up("manager"))).toBe("allow");
    expect(decide("manager", up("user"))).toBe("allow");
    expect(decide("manager", [])).toBe("allow");
  });
  it("target with no simap role -> allow", () => {
    expect(decide("manager", up(null))).toBe("allow");
  });
  it("unreadable role for a non-Admin actor -> refuse", () => {
    expect(decide("manager", up(undefined))).toBe("refuse");
  });
});
