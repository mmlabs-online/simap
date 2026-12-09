import { describe, expect, it } from "vitest";
import { workDateUtc7 } from "@/lib/presence/work-date";
import {
  claimControl,
  claimedText,
  dueText,
  isoDayUtc7,
  linkHost,
  missionsTabHref,
  missionsTabsFor,
  resolveMissionsTab,
  rewardText,
  statusLabel,
} from "./missions-state";
import { item } from "./fixtures";

const TODAY = "2026-12-09";
const control = (over: Parameters<typeof item>[0], superAdmin = false, today = TODAY) =>
  claimControl(item(over), today, superAdmin);

describe("tabs", () => {
  it("missionsTabsFor: manage only once ready and for Manager+; no claims for a super-admin", () => {
    expect(missionsTabsFor("user", false, true)).toEqual(["open", "claims"]);
    expect(missionsTabsFor("manager", false, true)).toEqual(["open", "claims", "manage"]);
    expect(missionsTabsFor("admin", true, true)).toEqual(["open", "manage"]);
    expect(missionsTabsFor("manager", false, false)).toEqual(["open", "claims"]);
    expect(missionsTabsFor("manager", false)).toContain("manage");
    expect(missionsTabsFor("user", false)).not.toContain("manage");
    expect(missionsTabsFor("admin", false)).toContain("manage");
  });
  it("resolveMissionsTab: claims for a user; manage for a user -> open; manage for a manager", () => {
    const user = missionsTabsFor("user", false, true);
    const manager = missionsTabsFor("manager", false, true);
    expect(resolveMissionsTab(["claims"], user)).toBe("claims");
    expect(resolveMissionsTab(["manage"], user)).toBe("open");
    expect(resolveMissionsTab(["manage"], manager)).toBe("manage");
    expect(resolveMissionsTab(["claims", "claims"], user)).toBe("open");
    expect(resolveMissionsTab(["nope"], user)).toBe("open");
    expect(resolveMissionsTab([], user)).toBe("open");
    expect(resolveMissionsTab(["claims"], missionsTabsFor("admin", true, true))).toBe("open");
  });
  it("missionsTabHref keeps the default tab's URL clean", () => {
    expect(missionsTabHref("/missions", "open")).toBe("/missions");
    expect(missionsTabHref("/missions", "claims")).toBe("/missions?tab=claims");
  });
});

describe("claimControl", () => {
  it("own mission, super-admin and each claim state", () => {
    expect(control({ isMine: true })).toEqual({ kind: "own" });
    expect(control({}, true)).toEqual({ kind: "none" });
    expect(control({ myClaim: { id: "c", status: "pending" } })).toEqual({ kind: "pending" });
    for (const status of ["approved", "rejected", "withdrawn"] as const) {
      expect(control({ myClaim: { id: "c", status } })).toEqual({ kind: "status", status });
    }
  });
  it("closed, past due, full, not accepting, else done", () => {
    expect(control({ status: "closed" })).toEqual({ kind: "reason", reason: "closed" });
    expect(control({ dueDate: "2026-12-08" })).toEqual({ kind: "reason", reason: "pastDue" });
    expect(control({ maxClaimants: 3, takenCount: 3 })).toEqual({ kind: "reason", reason: "full" });
    expect(control({ acceptsClaims: false })).toEqual({ kind: "reason", reason: "closed" });
    expect(control({ dueDate: TODAY, maxClaimants: 3, takenCount: 2 })).toEqual({ kind: "done" });
    expect(control({})).toEqual({ kind: "done" });
  });
  it("today edge: the due day is still open until UTC+7 midnight", () => {
    const at = (iso: string) => workDateUtc7(new Date(iso));
    expect(control({ dueDate: "2026-12-09" }, false, at("2026-12-09T16:59:59Z"))).toEqual({
      kind: "done",
    });
    expect(control({ dueDate: "2026-12-09" }, false, at("2026-12-09T17:00:00Z"))).toEqual({
      kind: "reason",
      reason: "pastDue",
    });
  });
});

describe("formatting", () => {
  it("statusLabel: every status has text and an icon", () => {
    expect(statusLabel("pending")).toEqual({ text: "Pending", icon: "schedule" });
    expect(statusLabel("approved").icon).toBe("check");
    expect(statusLabel("rejected").icon).toBe("block");
    expect(statusLabel("withdrawn").icon).toBe("undo");
  });
  it("dueText: null, a date, malformed", () => {
    expect(dueText(null)).toBe("No due date");
    expect(dueText("2026-12-24")).toBe("Due 24 Dec 2026");
    expect(dueText("soon")).toBe("Due soon");
  });
  it("claimedText: with and without a maximum", () => {
    expect(claimedText(3, null)).toBe("3 claimed");
    expect(claimedText(3, 5)).toBe("3 of 5 claimed");
  });
  it("rewardText: +50 points and +1 point", () => {
    expect(rewardText(50)).toBe("+50 points");
    expect(rewardText(1)).toBe("+1 point");
  });
  it("isoDayUtc7: a UTC instant as its UTC+7 day; invalid -> empty", () => {
    expect(isoDayUtc7("2026-12-09T17:30:00Z")).toBe("10 Dec 2026");
    expect(isoDayUtc7("nope")).toBe("");
  });
  it("linkHost: the host of an https link; anything else is null", () => {
    expect(linkHost("https://forms.example.com/s/1?x=2")).toBe("forms.example.com");
    expect(linkHost("http://forms.example.com")).toBeNull();
    expect(linkHost("javascript:alert(1)")).toBeNull();
    expect(linkHost("not a url")).toBeNull();
  });
});
