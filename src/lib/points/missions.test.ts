import { describe, expect, it } from "vitest";
import { mayManageMission, missionRewardCap } from "./missions";

describe("missionRewardCap", () => {
  it("manager gets the manager cap, admin the admin cap", () => {
    const s = { managerGrantCap: 50, adminGrantCap: 500 };
    expect(missionRewardCap("manager", s)).toBe(50);
    expect(missionRewardCap("admin", s)).toBe(500);
  });
});

describe("mayManageMission", () => {
  it("admin always (also memberless); manager only as the creator", () => {
    expect(mayManageMission({ tier: "admin", memberId: null }, "m1")).toBe(true);
    expect(mayManageMission({ tier: "admin", memberId: "m2" }, "m1")).toBe(true);
    expect(mayManageMission({ tier: "manager", memberId: "m1" }, "m1")).toBe(true);
    expect(mayManageMission({ tier: "manager", memberId: "m2" }, "m1")).toBe(false);
    expect(mayManageMission({ tier: "manager", memberId: null }, "m1")).toBe(false);
  });

  it("a user-tier creator (demoted manager) may not manage", () => {
    expect(mayManageMission({ tier: "user", memberId: "m1" }, "m1")).toBe(false);
  });
});
