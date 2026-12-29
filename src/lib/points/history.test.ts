import { describe, expect, it } from "vitest";
import { POINTS_DEFAULTS } from "./settings";
import {
  hideGranterOnGrants,
  toHistoryItem,
  toPublicSettings,
  lotteryPrizeParts,
  type PointsHistoryItem,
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
  it("gift: names the other member only when gift_member_id is set (PTS-16)", () => {
    const g = toHistoryItem(
      row({ source: "gift_received", gift_member_id: "m-1", gift_member_name: "Lan" }),
    );
    expect(g.gift).toEqual({ member: { id: "m-1", displayName: "Lan" } });
    expect("gift" in toHistoryItem(row({ source: "kudos" }))).toBe(false);
    expect("gift" in toHistoryItem(row({ source: "gift_sent", gift_member_id: null }))).toBe(false);
  });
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

  it("toPublicSettings exposes exactly the 17 public keys", () => {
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
      "eventRankingOn",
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
    ).toEqual({ drawNo: 12, number: null, jackpotShare: null, twoDigitCount: null });
  });
  it("toHistoryItem maps lottery_jackpot_share / lottery_two_digit_count on prize rows only", () => {
    const prize = toHistoryItem(
      row({
        source: "lottery_prize",
        lottery_draw_no: 12,
        lottery_jackpot_share: 1234,
        lottery_two_digit_count: 3,
      }),
    );
    expect(prize.lottery).toEqual({
      drawNo: 12,
      number: null,
      jackpotShare: 1234,
      twoDigitCount: 3,
    });
    const ticket = toHistoryItem(
      row({
        source: "lottery_ticket",
        lottery_draw_no: 12,
        lottery_number: 7,
        lottery_two_digit_count: 3,
      }),
    );
    expect(ticket.lottery).toEqual({ drawNo: 12, number: "007" });
  });
  it("null for other sources and when the columns are absent", () => {
    expect(toHistoryItem(row()).lottery).toBeNull();
    expect(toHistoryItem(row({ lottery_draw_no: null })).lottery).toBeNull();
  });
});

describe("lotteryPrizeParts", () => {
  const item = (
    amount: number,
    lottery: PointsHistoryItem["lottery"],
    source: PointsHistoryItem["source"] = "lottery_prize",
  ) => ({ source, amount, lottery });
  const l = (jackpotShare: unknown, twoDigitCount: unknown) =>
    ({ drawNo: 12, number: null, jackpotShare, twoDigitCount }) as PointsHistoryItem["lottery"];
  it("both parts, and 2-digit only (jackpot 0)", () => {
    expect(lotteryPrizeParts(item(1534, l(1234, 3)))).toEqual({
      jackpot: 1234,
      twoDigitCount: 3,
      twoDigitAmount: 300,
    });
    expect(lotteryPrizeParts(item(300, l(0, 3)))).toEqual({
      jackpot: 0,
      twoDigitCount: 3,
      twoDigitAmount: 300,
    });
  });
  it("null for jackpot only, other sources and bad or missing values", () => {
    expect(lotteryPrizeParts(item(1234, l(1234, 0)))).toBeNull();
    expect(lotteryPrizeParts(item(300, l(0, 3), "lottery_ticket"))).toBeNull();
    expect(lotteryPrizeParts(item(300, null))).toBeNull();
    expect(lotteryPrizeParts(item(300, l(null, null)))).toBeNull();
    expect(lotteryPrizeParts(item(300, l(-1, 3)))).toBeNull();
    expect(lotteryPrizeParts(item(300, l(0, 1.5)))).toBeNull();
    expect(lotteryPrizeParts(item(300, l(300, 3)))).toBeNull();
    expect(lotteryPrizeParts(item(300, l(400, 3)))).toBeNull();
  });
});

describe("toHistoryItem battle (GAM-12)", () => {
  it("battle: present only when the row has an opponent id", () => {
    const won = row({ source: "battle_payout", reason: null });
    expect(
      toHistoryItem({ ...won, battle_opponent_id: "m-1", battle_opponent_name: "Lan" }).battle,
    ).toEqual({ opponent: { id: "m-1", displayName: "Lan" } });
    expect(toHistoryItem({ ...won, battle_opponent_id: "m-1" }).battle).toEqual({
      opponent: { id: "m-1", displayName: null },
    });
    for (const none of [won, { ...won, battle_opponent_id: null, battle_opponent_name: null }]) {
      expect("battle" in toHistoryItem(none)).toBe(false);
    }
  });
});

describe("toHistoryItem xidach (GAM-17)", () => {
  it("is present for both roles and an empty list, absent when the column is null", () => {
    const hold = row({ source: "xidach_hold", reason: null });
    for (const xidach of [
      { role: "banker" as const, others: [] },
      { role: "player" as const, others: [{ displayName: "Lan", amount: null }] },
    ]) {
      expect(toHistoryItem({ ...hold, xidach }).xidach).toEqual(xidach);
    }
    for (const none of [hold, { ...hold, xidach: null }]) {
      expect("xidach" in toHistoryItem(none)).toBe(false);
    }
  });
});

describe("toHistoryItem tug (GAM-22)", () => {
  const play = row({ source: "tug_play", amount: -50, reason: null });

  it("maps the opponent number to its id", () => {
    const ids = [1, 2, 3, 4, 5].map((n) => toHistoryItem({ ...play, tug_opponent: n }).tug);
    expect(ids).toEqual(
      ["cat", "buffalo", "monkey", "elephant", "dragon"].map((opponent) => ({ opponent })),
    );
  });

  it("is absent for a null or unknown number", () => {
    for (const none of [play, { ...play, tug_opponent: null }, { ...play, tug_opponent: 6 }]) {
      expect("tug" in toHistoryItem(none)).toBe(false);
    }
  });
});
