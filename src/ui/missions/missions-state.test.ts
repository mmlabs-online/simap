import { describe, expect, it } from "vitest";
import type { DecideReport } from "@/lib/points/missions";
import { workDateUtc7 } from "@/lib/presence/work-date";
import {
  claimControl,
  decideSummary,
  pruneSelection,
  selectAllIds,
  totalPoints,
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
  it("rewardText: +50 cookies and +1 cookie", () => {
    expect(rewardText(50)).toBe("+50 cookies");
    expect(rewardText(1)).toBe("+1 cookie");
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

const pc = (n: number) => ({
  id: `c${n}`,
  member: { id: `m${n}`, displayName: `Member ${n}` },
  createdAt: "2026-12-09T03:00:00.000Z",
});

describe("selectAllIds, pruneSelection, totalPoints", () => {
  it("selectAllIds: 3 pending -> 3; 150 pending -> first 100, capped", () => {
    const three = selectAllIds([pc(1), pc(2), pc(3)]);
    expect(three.ids).toEqual(["c1", "c2", "c3"]);
    expect(three.capped).toBe(false);
    const many = selectAllIds(Array.from({ length: 150 }, (_, i) => pc(i)));
    expect(many.ids).toHaveLength(100);
    expect(many.ids[0]).toBe("c0");
    expect(many.capped).toBe(true);
    expect(selectAllIds(Array.from({ length: 100 }, (_, i) => pc(i))).capped).toBe(false);
  });

  it("pruneSelection keeps only ids still pending", () => {
    const out = pruneSelection(new Set(["c1", "c2", "gone"]), [pc(2), pc(3)]);
    expect([...out]).toEqual(["c2"]);
  });

  it("totalPoints: reward 50 x 3 -> +150 cookies", () => {
    expect(totalPoints(50, 3)).toBe("+150 cookies");
    expect(totalPoints(1, 1)).toBe("+1 cookie");
  });
});

describe("decideSummary", () => {
  const report = (over: Partial<DecideReport> = {}): DecideReport => ({
    decision: "approve",
    requested: 3,
    done: [
      { id: "a", ledgerEntryId: "l1", replay: false },
      { id: "b", ledgerEntryId: null, replay: true },
    ],
    skipped: [{ id: "c", code: "over_budget" }],
    remaining: 10,
    ...over,
  });
  const names = { a: "An", b: "Bình", c: "Nguyễn Thị Lan".normalize("NFC") };

  it("approve 2 of 3, a replay counts as done, over_budget shows the cookies left, NFC name kept", () => {
    const s = decideSummary(report(), names);
    expect(s.heading).toBe("Approved 2 of 3 claims");
    expect(s.tone).toBe("status");
    expect(s.skipped).toEqual([
      { id: "c", name: "Nguyễn Thị Lan", reason: "Over your monthly budget (10 cookies left)." },
    ]);
  });

  it("remaining null -> the budget text has no number", () => {
    const s = decideSummary(report({ remaining: null }), names);
    expect(s.skipped[0].reason).toBe("Over your monthly budget.");
  });

  it("each other code has its reason; an unknown code falls back", () => {
    const codes = ["own_claim", "not_pending", "member_not_assignable", "not_found"] as const;
    const s = decideSummary(
      report({ skipped: codes.map((code, i) => ({ id: `s${i}`, code })) }),
      {},
    );
    expect(new Set(s.skipped.map((r) => r.reason)).size).toBe(4);
    const odd = decideSummary(report({ skipped: [{ id: "z", code: "weird" as never }] }), {
      z: "Zed",
    });
    expect(odd.skipped[0].reason).toBe("Could not be decided.");
  });

  it("an unknown id shows the id; a null name shows a former member", () => {
    const s = decideSummary(
      report({
        skipped: [
          { id: "x1", code: "not_found" },
          { id: "x2", code: "not_found" },
        ],
      }),
      { x2: null },
    );
    expect(s.skipped.map((r) => r.name)).toEqual(["x1", "A former member"]);
  });

  it("nothing done -> alert; reject heading", () => {
    const s = decideSummary(
      report({ decision: "reject", done: [], skipped: [{ id: "c", code: "not_pending" }] }),
      names,
    );
    expect(s.tone).toBe("alert");
    expect(s.heading).toBe("Rejected 0 of 3 claims");
  });
});
