import { describe, expect, it } from "vitest";
import type { PointsHistoryItem } from "@/lib/points/history";
import type { PointsSource } from "@/lib/points/sources";
import { isCelebratedCredit, selectCelebration, type CelebrationMarker } from "./celebration";

const TODAY = "2026-12-11";
let n = 0;
const row = (o: Partial<PointsHistoryItem> & { id: string }): PointsHistoryItem => ({
  amount: 5,
  source: "kudos",
  reason: null,
  date: TODAY,
  createdAt: "2026-12-11T01:00:00Z",
  actor: { displayName: "Lan" },
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  ...o,
});
const id = (k: string) => `${k}-${++n}`;
const sel = (items: PointsHistoryItem[], marker: CelebrationMarker) =>
  selectCelebration({ items, marker, today: TODAY });
const at = (i: string): CelebrationMarker => ({ kind: "id", id: i });

describe("selectCelebration marker rules", () => {
  it("storage unavailable: nothing", () => {
    expect(sel([row({ id: "a" })], { kind: "unavailable" })).toEqual({ kind: "none" });
  });
  it("first use: silent move", () => {
    expect(sel([row({ id: "a" }), row({ id: "b" })], { kind: "none" })).toEqual({
      kind: "move",
      newestId: "a",
    });
  });
  it("empty history: nothing", () => {
    expect(sel([], { kind: "none" })).toEqual({ kind: "none" });
    expect(sel([], at("x"))).toEqual({ kind: "none" });
  });
  it("marker at newest: nothing", () => {
    expect(sel([row({ id: "a" }), row({ id: "b" })], at("a"))).toEqual({ kind: "none" });
  });
  it("rows after the marker only", () => {
    const r = sel(
      [row({ id: "a", amount: 3 }), row({ id: "m", amount: 100 }), row({ id: "o", amount: 50 })],
      at("m"),
    );
    expect(r).toMatchObject({ kind: "celebrate", newestId: "a", total: 3 });
  });
  it("marker missing from page", () => {
    const r = sel([row({ id: "a", amount: 3 }), row({ id: "b", amount: 4 })], at("gone"));
    expect(r).toMatchObject({ kind: "celebrate", newestId: "a", total: 7 });
  });
  it("only non-qualifying new rows: silent move", () => {
    const r = sel([row({ id: "a", source: "purchase", amount: -5 }), row({ id: "m" })], at("m"));
    expect(r).toEqual({ kind: "move", newestId: "a" });
  });
});

describe("what qualifies", () => {
  it("qualifies only positive celebrated sources", () => {
    const ok: PointsSource[] = [
      "checkin",
      "checkin_early",
      "device_return_on_time",
      "profile_complete",
      "kudos",
      "grant",
      "mission",
    ];
    for (const source of ok) expect(isCelebratedCredit(row({ id: "x", source }))).toBe(true);
  });
  it("skips debits, reversals, music refunds and reversed credits", () => {
    const no: Partial<PointsHistoryItem>[] = [
      { source: "purchase", amount: -5 },
      { source: "music_upload", amount: -5 },
      { source: "music_queue", amount: -5 },
      { source: "music_skip", amount: -5 },
      { source: "music_refund", amount: 5 },
      { source: "reversal", amount: -5 },
      { source: "kudos", reversed: true },
      { source: "grant", amount: 0 },
    ];
    for (const o of no) expect(isCelebratedCredit(row({ id: "x", ...o }))).toBe(false);
  });
});

describe("lines", () => {
  const first = (i: string, date = TODAY) =>
    row({ id: i, source: "checkin", amount: 2, date, createdAt: null, actor: null });
  const early = (i: string, date = TODAY) =>
    row({ id: i, source: "checkin_early", amount: 5, date, createdAt: null, actor: null });
  const lines = (items: PointsHistoryItem[]) => {
    const r = sel([...items, row({ id: "m" })], at("m"));
    if (r.kind !== "celebrate") throw new Error("expected celebrate");
    return r;
  };

  it("merges the check-in pair by work date", () => {
    for (const items of [
      [early("e"), first("f")],
      [first("f"), early("e")],
    ]) {
      const r = lines(items);
      expect(r.lines).toEqual([
        { kind: "checkin", date: TODAY, isToday: true, first: 2, early: 5 },
      ]);
      expect(r.total).toBe(7);
    }
  });
  it("different dates; lone first; lone early: no merge", () => {
    expect(lines([early("e", "2026-12-10"), first("f")]).lines).toHaveLength(2);
    expect(lines([first("f")]).lines).toEqual([
      { kind: "checkin", date: TODAY, isToday: true, first: 2, early: null },
    ]);
    expect(lines([early("e")]).lines).toEqual([
      { kind: "checkin", date: TODAY, isToday: true, first: null, early: 5 },
    ]);
  });
  it("total includes folded rows", () => {
    const items = Array.from({ length: 6 }, (_, i) => row({ id: `k${i}`, amount: 1 }));
    const r = lines(items);
    expect(r.total).toBe(6);
    expect(r.lines).toHaveLength(4);
  });
  it("caps at 4 lines, more counts lines", () => {
    const items = [
      early("e"),
      first("f"),
      row({ id: "k1" }),
      row({ id: "k2" }),
      row({ id: "k3" }),
      row({ id: "k4" }),
    ];
    const r = lines(items);
    expect(r.lines).toHaveLength(4);
    expect(r.more).toBe(1);
    expect(r.total).toBe(7 + 20);
  });
  it("lines newest first", () => {
    const r = lines([
      row({ id: "a", source: "mission", amount: 20, reason: "Survey" }),
      row({ id: "b", source: "profile_complete" }),
    ]);
    expect(r.lines.map((l) => l.kind)).toEqual(["mission", "auto"]);
  });
  it("check-in lines carry no time; isToday follows today", () => {
    const r = lines([first("f", "2026-12-10")]);
    expect(r.lines[0]).toEqual({
      kind: "checkin",
      date: "2026-12-10",
      isToday: false,
      first: 2,
      early: null,
    });
    expect(Object.keys(r.lines[0])).not.toContain("time");
  });
  it("actor shapes", () => {
    const r = lines([
      row({ id: "a", source: "grant", actor: null, reason: "R" }),
      row({ id: "b", source: "kudos", actor: { displayName: null } }),
    ]);
    expect(r.lines).toEqual([
      { kind: "grant", amount: 5, from: { kind: "system" }, reason: "R" },
      { kind: "kudos", amount: 5, from: { kind: "person", name: null }, reason: null },
    ]);
  });
});

describe("SiLoteri prize celebration (PTS-14, OQ-266)", () => {
  const prize = (i: string, o: Partial<PointsHistoryItem> = {}) =>
    row({
      id: i,
      source: "lottery_prize",
      amount: 1234,
      actor: null,
      lottery: { drawNo: 12, number: null },
      ...o,
    });
  it("lottery_prize is celebrated as a lottery line with the draw number", () => {
    expect(sel([prize("p"), row({ id: "m" })], at("m"))).toEqual({
      kind: "celebrate",
      newestId: "p",
      total: 1234,
      lines: [{ kind: "lottery", amount: 1234, drawNo: 12, parts: null }],
      more: 0,
    });
    const r = sel([prize("p", { lottery: null }), row({ id: "m" })], at("m"));
    expect(r).toMatchObject({ lines: [{ kind: "lottery", drawNo: null }] });
  });
  it("lottery_prize with 2-digit parts → one lottery line with parts", () => {
    const r = sel(
      [
        prize("p", {
          amount: 1534,
          lottery: { drawNo: 12, number: null, jackpotShare: 1234, twoDigitCount: 3 },
        }),
        row({ id: "m" }),
      ],
      at("m"),
    );
    expect(r).toMatchObject({
      lines: [
        {
          kind: "lottery",
          parts: { jackpot: 1234, twoDigitCount: 3, twoDigitAmount: 300 },
        },
      ],
    });
  });
  it("lottery_ticket, a reversed prize and a zero amount are not celebrated", () => {
    expect(isCelebratedCredit(prize("a"))).toBe(true);
    expect(isCelebratedCredit(prize("a", { source: "lottery_ticket", amount: -10 }))).toBe(false);
    expect(isCelebratedCredit(prize("a", { source: "lottery_ticket", amount: 10 }))).toBe(false);
    expect(isCelebratedCredit(prize("a", { reversed: true }))).toBe(false);
    expect(isCelebratedCredit(prize("a", { amount: 0 }))).toBe(false);
  });
  it("prize mixed with check-in keeps order, cap and more", () => {
    const items = [
      prize("p"),
      row({ id: "c", source: "checkin", amount: 2 }),
      row({ id: "k1" }),
      row({ id: "k2" }),
      row({ id: "k3" }),
      row({ id: "old" }),
    ];
    const r = sel(items, at("old"));
    expect(r).toMatchObject({ kind: "celebrate", total: 1234 + 2 + 15, more: 1 });
    if (r.kind === "celebrate") {
      expect(r.lines).toHaveLength(4);
      expect(r.lines[0]).toMatchObject({ kind: "lottery" });
      expect(r.lines[1]).toMatchObject({ kind: "checkin" });
    }
  });
});

describe("gift_received (PTS-16)", () => {
  it("is celebrated with the giver's name and the message", () => {
    const g = row({
      id: "g",
      source: "gift_received",
      amount: 20,
      reason: "Thanks for the help",
      actor: null,
      gift: { member: { id: "m1", displayName: "Lan" } },
    });
    expect(isCelebratedCredit(g)).toBe(true);
    const r = sel([g, row({ id: "old" })], at("old"));
    expect(r.kind).toBe("celebrate");
    if (r.kind === "celebrate") {
      expect(r.total).toBe(20);
      expect(r.lines[0]).toEqual({
        kind: "gift",
        amount: 20,
        from: "Lan",
        reason: "Thanks for the help",
      });
    }
  });
  it("a reversed gift is skipped and gift_sent is never celebrated", () => {
    expect(isCelebratedCredit(row({ id: "r", source: "gift_received", reversed: true }))).toBe(
      false,
    );
    expect(isCelebratedCredit(row({ id: "s", source: "gift_sent", amount: -5 }))).toBe(false);
  });
});

describe("event_return (D242)", () => {
  it("is never celebrated", () => {
    expect(isCelebratedCredit(row({ id: "e", source: "event_return", amount: 50 }))).toBe(false);
  });
});

describe("pet battle rows (GAM-12, OQ-355)", () => {
  const battle = () => [
    row({ id: id("won"), source: "battle_payout", amount: 20, actor: null }),
    row({ id: id("back"), source: "battle_refund", amount: 10, actor: null }),
    row({ id: id("stake"), source: "battle_stake", amount: -10, actor: null }),
  ];

  it("battle rows never celebrate", () => {
    const rows = battle();
    for (const r of rows) expect(isCelebratedCredit(r)).toBe(false);
    const marker = row({ id: "seen" });
    expect(sel([...rows, marker], at("seen"))).toMatchObject({ kind: "move" });
  });

  it("a battle payout next to a grant is not in the total", () => {
    const grant = row({ id: "g", source: "grant", amount: 7 });
    expect(sel([...battle(), grant, row({ id: "seen" })], at("seen"))).toMatchObject({
      kind: "celebrate",
      total: 7,
    });
  });
});

describe("xì dách rows are not celebrated (GAM-17)", () => {
  const hold = row({ id: "h", source: "xidach_hold", amount: -20 });
  const back = row({ id: "r", source: "xidach_return", amount: 40 });

  it("neither row qualifies, and alone they only move the marker", () => {
    expect(isCelebratedCredit(hold)).toBe(false);
    expect(isCelebratedCredit(back)).toBe(false);
    expect(sel([back, hold, row({ id: "m" })], at("m"))).toEqual({ kind: "move", newestId: "r" });
  });

  it("beside a grant only the grant counts", () => {
    const grant = row({ id: "g", source: "grant", amount: 3 });
    expect(sel([back, grant, row({ id: "m" })], at("m"))).toMatchObject({
      kind: "celebrate",
      total: 3,
    });
  });
});

describe("tug-of-war rows are not celebrated (GAM-22)", () => {
  const play = row({ id: "p", source: "tug_play", amount: -50 });
  const reward = row({ id: "r", source: "tug_reward", amount: 100 });

  it("neither row qualifies, and alone they only move the marker", () => {
    expect(isCelebratedCredit(play)).toBe(false);
    expect(isCelebratedCredit(reward)).toBe(false);
    expect(sel([reward, play, row({ id: "m" })], at("m"))).toEqual({
      kind: "move",
      newestId: "r",
    });
  });

  it("beside a grant only the grant counts", () => {
    const grant = row({ id: "g", source: "grant", amount: 3 });
    expect(sel([reward, grant, row({ id: "m" })], at("m"))).toMatchObject({
      kind: "celebrate",
      total: 3,
    });
  });
});
