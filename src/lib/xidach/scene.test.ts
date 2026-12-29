import { describe, expect, it } from "vitest";
import { announceRound, bindChoice, listOpen, xidachScene, type AnnounceMemory } from "./scene";
import { settle, type Card } from "./rules";
import { roundViewFor, type RoomXidachState, type RoundRecord } from "./view";

const NOW = Date.parse("2026-12-29T03:00:00.000Z");

/** Lib code may not use the UI's fixtures: a small round of its own. */
const fx = {
  LAN: { memberId: "m-lan" },
  MINH: { memberId: "m-minh" },
  BETS: [
    { memberId: "m-binh", name: "Binh", bet: 10 },
    { memberId: "m-thao", name: "Thao", bet: 20 },
  ],
  recordFixture(
    players: { memberId: string; name: string; bet: number; cards?: Card[] }[] = [],
    o: Partial<RoundRecord> = {},
  ): RoundRecord {
    return {
      id: "r1",
      roomId: "room",
      status: "betting",
      minBet: 5,
      maxBet: 20,
      bank: 120,
      betTotal: players.reduce((n, p) => n + p.bet, 0),
      deadlineAt: NOW + 45_000,
      endedAt: null,
      banker: { memberId: "m-lan", name: "Lan", cardCount: 0, cards: null },
      hands: players.map((p, i) => ({
        ...p,
        cardCount: p.cards?.length ?? 0,
        cards: p.cards ?? null,
        seat: i + 1,
        ended: null,
        result: null,
        amount: null,
      })),
      ...o,
    };
  },
  dealtFixture(o: { status?: "players" | "banker" | "finished"; mine?: Card[] } = {}): RoundRecord {
    const status = o.status ?? "players";
    const finished = status === "finished";
    const banker: Card[] = ["10C", "8D"];
    const record = fx.recordFixture(
      [
        { memberId: "m-minh", name: "Minh", bet: 10, cards: o.mine ?? ["AS", "7H"] },
        { memberId: "m-binh", name: "Binh", bet: 10, cards: ["10H", "8S"] },
      ],
      {
        status,
        deadlineAt: finished ? null : NOW + 32_000,
        endedAt: finished ? NOW : null,
        banker: { memberId: "m-lan", name: "Lan", cardCount: 2, cards: banker },
      },
    );
    return {
      ...record,
      hands: record.hands.map((h) => {
        const s = finished ? settle(h.cards!, banker, h.bet) : null;
        return { ...h, result: s?.result ?? null, amount: s?.delta ?? null };
      }),
    };
  },
};
const state = (r: RoundRecord | null, viewer: string | null = "nobody"): RoomXidachState => ({
  serverNow: new Date(NOW).toISOString(),
  hasTable: true,
  enabled: true,
  round: r && roundViewFor(viewer, r, NOW, true),
});
const scene = (r: RoundRecord | null, viewer?: string | null, at = NOW) =>
  xidachScene(state(r, viewer), at);

const betting = fx.recordFixture(fx.BETS);
const players = fx.dealtFixture();
const banker = fx.dealtFixture({ status: "banker" });
const finished = fx.dealtFixture({ status: "finished" });

describe("xidachScene", () => {
  it.each([
    ["banker", fx.LAN.memberId, "banker"],
    ["player", fx.MINH.memberId, "player"],
    ["spectator", "nobody", "spectator"],
    ["grant account", null, "spectator"],
  ])("every phase for the %s", (_, viewer, you) => {
    for (const record of [betting, players, banker, finished]) {
      const s = scene(record, viewer)!;
      expect(s.phase).toBe(record.status);
      // The bet viewer of the betting round holds no seat there.
      if (record !== betting) expect(s.you).toBe(you);
      expect(s.banker.name).toBe("Lan");
      expect(s.players.map((p) => p.seat)).toEqual(record.hands.map((h) => h.seat));
      expect(s.players.map((p) => p.cardCount)).toEqual(record.hands.map((h) => h.cardCount));
      expect(s.range).toEqual(record === betting ? { min: 5, max: 20 } : undefined);
      expect(s.players.some((p) => p.result !== undefined)).toBe(record === finished);
      expect(s.banker.cards !== undefined).toBe(record === finished);
    }
  });

  it("is null without a round, for a cancelled one and at the end of the reveal", () => {
    expect(scene(null)).toBeNull();
    expect(scene(fx.recordFixture([], { status: "cancelled" }))).toBeNull();
    const until = scene(finished)!.until!;
    expect(scene(finished, "nobody", until - 1)).not.toBeNull();
    expect(scene(finished, "nobody", until)).toBeNull();
    // A live round past its deadline stays until a read moves it on.
    expect(scene(betting, "nobody", NOW + 3_600_000)).not.toBeNull();
  });

  it("no money and no early face, for any viewer", () => {
    const record = { ...players, hands: players.hands.map((h) => ({ ...h, ended: true })) };
    for (const viewer of [fx.LAN.memberId, fx.MINH.memberId, "nobody"]) {
      for (const r of [betting, record, banker]) {
        const text = JSON.stringify(scene(r, viewer));
        expect(text).not.toMatch(/"(bet|bank|amount|betCap|handEnded|ended|cards)":/);
        expect(text).not.toContain('"AS"');
      }
    }
    expect(JSON.stringify(scene(finished, fx.LAN.memberId))).not.toMatch(
      /"(bet|bank|amount|betCap|handEnded)":/,
    );
  });

  it("keeps its key while nothing shown changes", () => {
    const key = (s: RoomXidachState) => xidachScene(s, NOW)!.key;
    const base = state(players, fx.MINH.memberId);
    expect(key({ ...base, serverNow: "2030-01-01T00:00:00.000Z" })).toBe(key(base));
    expect(key({ ...base, round: { ...base.round!, betCap: 3, handEnded: true } })).toBe(key(base));

    const keys = [
      betting,
      fx.recordFixture([...fx.BETS, { ...fx.MINH, name: "Minh", bet: 5 }]),
      players,
      fx.dealtFixture({ mine: ["AS", "7H", "2D"] }),
      banker,
      finished,
      { ...finished, id: "another" },
    ].map((r) => scene(r)!.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("announceRound", () => {
  const run = (steps: (RoundRecord | null)[], viewer = "nobody") => {
    let memory: AnnounceMemory | null = null;
    return steps.map((r) => {
      const step = announceRound(memory, scene(r, viewer));
      memory = step.memory;
      return step.event;
    });
  };

  it("says nothing of what was there at the first read", () => {
    expect(run([betting, betting])).toEqual([null, null]);
    expect(run([players, banker])).toEqual([null, null]);
  });

  it("says opened, dealt and result once each", () => {
    expect(run([null, betting, betting, players, banker, finished, finished])).toEqual([
      null,
      "opened",
      null,
      "dealt",
      null,
      "result",
      null,
    ]);
  });

  it("is silent for the banker and the players", () => {
    for (const viewer of [fx.LAN.memberId, fx.MINH.memberId]) {
      expect(run([null, players, finished], viewer)).toEqual([null, null, null]);
    }
  });

  it("says no more of a cancelled round and does not repeat one that comes back", () => {
    expect(run([null, betting, null, betting])).toEqual([null, "opened", null, null]);
  });
});

describe("listOpen", () => {
  const at = { roundId: "r", phase: "finished", you: "spectator", desktop: true } as const;

  it("opens by itself at the reveal, on a wide screen, for a spectator only", () => {
    expect(listOpen(null, at)).toBe(true);
    expect(listOpen(null, { ...at, phase: "players" })).toBe(false);
    expect(listOpen(null, { ...at, desktop: false })).toBe(false);
    expect(listOpen(null, { ...at, you: "player" })).toBe(false);
    expect(listOpen(null, { ...at, roundId: null, phase: null, you: null })).toBe(false);
  });

  it("holds the member's choice for its round", () => {
    expect(listOpen({ roundId: "r", open: false }, at)).toBe(false);
    expect(listOpen({ roundId: "r", open: true }, { ...at, desktop: false })).toBe(true);
    expect(listOpen({ roundId: "old", open: true }, { ...at, phase: "betting" })).toBe(false);
    expect(listOpen({ roundId: "old", open: false }, at)).toBe(true);
  });

  it("binds a choice made with no round to the next round only", () => {
    for (const open of [false, true]) {
      let choice = bindChoice({ roundId: null, open }, null);
      const shown = (roundId: string | null) => {
        choice = bindChoice(choice, roundId);
        return listOpen(choice, { ...at, roundId });
      };
      expect(shown(null)).toBe(open);
      expect(shown("first")).toBe(open);
      // Between the rounds it is closed, and the next reveal opens by itself again.
      expect(listOpen(choice, { ...at, roundId: null, phase: null, you: null })).toBe(false);
      expect(shown("second")).toBe(true);
    }
  });
});
