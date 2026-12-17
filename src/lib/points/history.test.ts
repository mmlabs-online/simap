import { describe, expect, it } from "vitest";
import { POINTS_DEFAULTS } from "./settings";
import {
  hideGranterOnGrants,
  toHistoryItem,
  toPublicSettings,
  type PointsHistoryRow,
} from "./history";

const row = (o: Partial<PointsHistoryRow> = {}): PointsHistoryRow => ({
  id: "i1",
  amount: 5,
  source: "grant",
  reason: "because",
  reverses: null,
  work_date: null,
  created_at: "2026-12-01T03:00:00.000000Z",
  earn_month: "2026-12",
  by_system: false,
  actor_name: "Mai",
  reversed: false,
  ...o,
});

describe("toHistoryItem", () => {
  it("checkin_early: date = work date, createdAt null even if a created_at is passed", () => {
    const i = toHistoryItem(
      row({
        source: "checkin_early",
        work_date: "2026-12-02",
        created_at: "2026-12-02T01:23:00.000000Z",
        by_system: true,
      }),
    );
    expect(i.date).toBe("2026-12-02");
    expect(i.createdAt).toBeNull();
    expect(i.actor).toBeNull();
  });
  it("checkin: date = work date, createdAt null even if a created_at is passed", () => {
    const i = toHistoryItem(
      row({
        source: "checkin",
        work_date: "2026-12-02",
        created_at: "2026-12-02T01:23:00.000000Z",
        by_system: true,
      }),
    );
    expect(i.date).toBe("2026-12-02");
    expect(i.createdAt).toBeNull();
  });
  it("UTC+7 date from created_at", () => {
    const i = toHistoryItem(row({ created_at: "2026-11-30T17:30:00.000000Z" }));
    expect(i.date).toBe("2026-12-01");
    expect(i.createdAt).toBe("2026-11-30T17:30:00.000000Z");
  });
  it("actor: person with no member row -> {displayName:null}; ref never in the item", () => {
    const i = toHistoryItem({ ...row({ actor_name: null }), ref: "secret" } as PointsHistoryRow);
    expect(i.actor).toEqual({ displayName: null });
    expect(JSON.stringify(i)).not.toContain("secret");
    expect("ref" in i).toBe(false);
  });
});

describe("hideGranterOnGrants", () => {
  const lan = { displayName: "Lan" };
  it("drops the actor on grant rows only", () => {
    const g = { ...toHistoryItem(row({ by_system: false, actor_name: "Lan" })) };
    expect(g.actor).toEqual(lan);
    expect(hideGranterOnGrants(g)).toEqual({ ...g, actor: null });
    for (const source of ["mission", "kudos", "reversal"] as const) {
      const i = { ...g, source, actor: lan };
      expect(hideGranterOnGrants(i)).toBe(i);
    }
  });
});

describe("toPublicSettings", () => {
  it("drops the three cap/budget keys and nothing else", () => {
    const p = toPublicSettings(POINTS_DEFAULTS);
    expect(Object.keys(p).sort()).toEqual(
      Object.keys(POINTS_DEFAULTS)
        .filter((k) => !["managerGrantCap", "managerWeeklyBudget", "adminGrantCap"].includes(k))
        .sort(),
    );
  });

  it("toPublicSettings exposes exactly the 16 public keys", () => {
    const p = toPublicSettings(POINTS_DEFAULTS);
    expect(
      Object.keys(p).sort(),
      "A new PointsSettings key is public only by a deliberate decision (PTS-02, OQ-207): update this list on purpose.",
    ).toEqual([
      "checkinCutoffMinutes",
      "checkinEarlyOn",
      "checkinEarlyPoints",
      "checkinOn",
      "checkinPoints",
      "deviceReturnOnTimeOn",
      "deviceReturnOnTimePoints",
      "enabled",
      "kudosPairLimit",
      "kudosPoints",
      "kudosWeeklyBudget",
      "musicQueuePrice",
      "musicSkipPrice",
      "musicUploadPrice",
      "profileCompleteOn",
      "profileCompletePoints",
    ]);
    for (const k of [
      "managerGrantCap",
      "managerWeeklyBudget",
      "managerMonthlyBudget",
      "adminGrantCap",
    ]) {
      expect(k in p).toBe(false);
    }
  });

  it("toPublicSettings keeps the three music prices and still drops the grant limits", () => {
    const p = toPublicSettings(POINTS_DEFAULTS) as Record<string, unknown>;
    expect([p.musicUploadPrice, p.musicQueuePrice, p.musicSkipPrice]).toEqual([1, 1, 2]);
    expect("managerGrantCap" in p || "adminGrantCap" in p || "managerWeeklyBudget" in p).toBe(
      false,
    );
  });
});

describe("toHistoryItem lottery", () => {
  it("maps draw and ticket number (three digits) and a prize with no number", () => {
    expect(
      toHistoryItem(row({ source: "lottery_ticket", lottery_draw_no: 12, lottery_number: 7 }))
        .lottery,
    ).toEqual({ drawNo: 12, number: "007" });
    expect(
      toHistoryItem(row({ source: "lottery_prize", lottery_draw_no: 12, lottery_number: null }))
        .lottery,
    ).toEqual({ drawNo: 12, number: null });
  });
  it("null for other sources and when the columns are absent", () => {
    expect(toHistoryItem(row()).lottery).toBeNull();
    expect(toHistoryItem(row({ lottery_draw_no: null })).lottery).toBeNull();
  });
});
