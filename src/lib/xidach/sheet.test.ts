import { describe, expect, it } from "vitest";
import {
  betIssue,
  followMine,
  isBusyAnswer,
  mergeAnswer,
  mergeRound,
  nextWake,
  openDefaults,
  openIssue,
  sheetFor,
  tableButton,
  type SheetIntent,
} from "./sheet";
import type { MyXidachState, RoomXidachState, RoundView, XidachStatus } from "./view";

const ROOM = "room-1";
const seated = (memberId: string, cardCount = 0) => ({
  memberId,
  name: memberId,
  cardCount,
  cards: null,
});

function round(o: Partial<RoundView> = {}): RoundView {
  return {
    id: "r1",
    roomId: ROOM,
    status: "betting",
    you: "banker",
    minBet: 5,
    maxBet: 20,
    deadlineAt: "2026-12-29T03:01:00.000Z",
    banker: seated("lan"),
    players: [],
    ...o,
  };
}
const players = (n: number, cards = 0) =>
  Array.from({ length: n }, (_, i) => ({ ...seated(`p${i}`, cards), seat: i + 1 }));

const me: MyXidachState = {
  serverNow: "2026-12-29T03:00:00.000Z",
  enabled: true,
  balance: 100,
  round: null,
};
const room = (r: RoundView | null): RoomXidachState => ({
  serverNow: me.serverNow,
  hasTable: true,
  enabled: true,
  round: r,
});

const OPEN: SheetIntent = { kind: "open", roomId: ROOM };
const BET: SheetIntent = { kind: "bet", roomId: ROOM, roundId: "r1" };
const OWN: SheetIntent = { kind: "round", roundId: "r1" };

const sheet = (i: Partial<Parameters<typeof sheetFor>[0]>) =>
  sheetFor({ intent: OWN, me, followed: null, room: null, ...i });

describe("sheetFor", () => {
  it("is closed without an intent", () => {
    expect(sheet({ intent: null, followed: round() })).toEqual({ kind: "closed" });
  });

  it.each<[XidachStatus, string]>([
    ["betting", "waiting"],
    ["players", "play"],
    ["banker", "play"],
    ["finished", "result"],
    ["cancelled", "ended"],
  ])("follows the own round: %s shows %s, for banker and player", (status, kind) => {
    for (const you of ["banker", "player"] as const) {
      expect(sheet({ followed: round({ status, you }) }).kind).toBe(kind);
    }
  });

  it("an own round not read yet is loading", () => {
    expect(sheet({})).toEqual({ kind: "loading" });
    expect(sheet({ followed: round({ id: "other" }) })).toEqual({ kind: "loading" });
  });

  it("the open form waits for the own read", () => {
    expect(sheet({ intent: OPEN, me: null }).kind).toBe("loading");
    expect(sheet({ intent: OPEN }).kind).toBe("open");
  });

  it("a form whose member is in a round of that room shows it: a lost open found by a read", () => {
    expect(sheet({ intent: OPEN, followed: round() }).kind).toBe("waiting");
    expect(sheet({ intent: BET, followed: round({ id: "r2" }) }).kind).toBe("waiting");
  });

  it("an own round of another room, or an ended one, leaves the open form", () => {
    expect(sheet({ intent: OPEN, followed: round({ roomId: "room-2" }) }).kind).toBe("open");
    expect(sheet({ intent: OPEN, followed: round({ status: "finished" }) }).kind).toBe("open");
  });

  it("the bet form follows the room's round", () => {
    const spectator = (status: XidachStatus, id = "r1") =>
      room(round({ id, status, you: "spectator" }));
    expect(sheet({ intent: BET }).kind).toBe("loading");
    expect(sheet({ intent: BET, room: spectator("betting") }).kind).toBe("bet");
    expect(sheet({ intent: BET, me: null, room: spectator("betting") }).kind).toBe("loading");
    for (const status of ["players", "banker", "finished"] as const) {
      expect(sheet({ intent: BET, room: spectator(status) })).toEqual({
        kind: "ended",
        reason: "started",
      });
    }
    expect(sheet({ intent: BET, room: room(null) })).toEqual({ kind: "ended", reason: "gone" });
    expect(sheet({ intent: BET, room: spectator("betting", "r2") })).toEqual({
      kind: "ended",
      reason: "gone",
    });
  });

  it("the room read showing the own bet first is loading, not ended", () => {
    expect(sheet({ intent: BET, room: room(round({ you: "player" })) }).kind).toBe("loading");
  });
});

describe("tableButton", () => {
  const base = { near: true, superAdmin: false, ownLive: false, room: room(null) };
  const theirs = (o: Partial<RoundView> = {}) => ({
    ...base,
    room: room(round({ you: "spectator", ...o })),
  });

  it("offers opening at a free table", () => {
    expect(tableButton(base)).toBe("open");
  });

  it.each([
    ["not near", { near: false }],
    ["a grant account", { superAdmin: true }],
    ["an own live round", { ownLive: true }],
    ["no room read", { room: null }],
    ["no table", { room: { ...room(null), hasTable: false } }],
    ["the game off", { room: { ...room(null), enabled: false } }],
  ])("is null with %s", (_, o) => {
    expect(tableButton({ ...base, ...o })).toBeNull();
  });

  it("offers joining while the bank may still cover a bet", () => {
    expect(tableButton(theirs())).toBe("join");
    expect(tableButton(theirs({ betCap: 12 }))).toBe("join");
    expect(tableButton(theirs({ betCap: 0 }))).toBeNull();
    expect(tableButton(theirs({ players: players(5) }))).toBe("join");
    expect(tableButton(theirs({ players: players(6) }))).toBeNull();
  });

  it("is null for a round being played or shown, and for one the viewer is in", () => {
    for (const status of ["players", "banker", "finished"] as const) {
      expect(tableButton(theirs({ status }))).toBeNull();
    }
    expect(tableButton(theirs({ you: "player" }))).toBeNull();
  });
});

const read = (r: RoundView, second = 0) => ({
  serverNow: `2026-12-29T03:00:${String(second).padStart(2, "0")}.000Z`,
  round: r,
});

describe("merging", () => {
  it.each<[string, RoundView, RoundView]>([
    ["a new player", round(), round({ players: players(1) })],
    ["the deal", round({ players: players(1) }), round({ status: "players", players: players(1) })],
    [
      "a drawn card",
      round({ status: "players", players: players(1, 2) }),
      round({ status: "players", players: players(1, 3) }),
    ],
    [
      "an own stand",
      round({ status: "players", you: "player", handEnded: false }),
      round({ status: "players", you: "player", handEnded: true }),
    ],
    ["the end", round({ status: "banker" }), round({ status: "finished" })],
  ])("keeps the further read in either order: %s", (_, before, after) => {
    // The older answer is stamped later.
    expect(mergeRound(read(before, 9), read(after, 1)).round).toBe(after);
    expect(mergeRound(read(after, 1), read(before, 9)).round).toBe(after);
  });

  it("with the same progress the later answer wins", () => {
    const [a, b] = [read(round({ betCap: 5 }), 1), read(round({ betCap: 20 }), 2)];
    expect(mergeRound(a, b)).toBe(b);
    expect(mergeRound(b, a)).toBe(b);
  });

  it("another round wins only when later, but an own write replaces an ended one", () => {
    const ended = read(round({ status: "finished" }), 5);
    const next = read(round({ id: "r2" }), 1);
    expect(mergeRound(ended, next)).toBe(ended);
    expect(mergeAnswer(ended, next)).toBe(next);
    const live = read(round(), 5);
    expect(mergeAnswer(live, next)).toBe(live);
  });
});

describe("followMine", () => {
  const mine = (o: { round?: RoundView | null; last?: RoundView }, second = 2) => ({
    serverNow: read(round(), second).serverNow,
    round: o.round ?? null,
    last: o.last,
  });
  const live = read(round(), 1);

  it("takes the own round of the read", () => {
    expect(followMine(null, mine({ round: round() }))?.round.id).toBe("r1");
  });

  it("a live round that left the read ends as `last` with the same id says", () => {
    const cancelled = round({ status: "cancelled", deadlineAt: null });
    expect(followMine(live, mine({ last: cancelled }))?.round).toBe(cancelled);
  });

  it("ignores a `last` of another id, and an older read without the round", () => {
    const other = round({ id: "r0", status: "finished" });
    expect(followMine(live, mine({ last: other }))).toBe(live);
    expect(followMine(live, mine({}))).toBe(live);
    expect(followMine(null, mine({ last: other }))).toBeNull();
  });

  it("drops a live round that nothing mentions once its phase is over", () => {
    expect(followMine(live, { ...mine({}), serverNow: "2026-12-29T03:02:00.000Z" })).toBeNull();
  });

  it("keeps an ended round", () => {
    const ended = read(round({ status: "finished" }), 1);
    expect(followMine(ended, mine({}))).toBe(ended);
  });
});

describe("wake time and busy answers", () => {
  it("wakes at the deadline of every phase", () => {
    expect(nextWake(round({ status: "finished" }))).toBe(Date.parse("2026-12-29T03:01:00.000Z"));
    expect(nextWake(round({ deadlineAt: null }))).toBeNull();
    expect(nextWake(null)).toBeNull();
  });

  it("only a 503 with Retry-After says nothing was written", () => {
    expect(isBusyAnswer({ code: "unavailable", status: 503, retryAfterS: 1 })).toBe(true);
    expect(isBusyAnswer({ code: "unavailable", status: 503 })).toBe(false);
    expect(isBusyAnswer({ code: "unavailable", status: null })).toBe(false);
  });
});

describe("forms", () => {
  it.each([
    [null, "10", "60"],
    [0, "1", "0"],
    [1, "1", "1"],
    [2, "1", "2"],
    [59, "10", "59"],
    [60, "10", "60"],
    [500, "10", "60"],
  ])("defaults for a balance of %s", (balance, maxBet, bank) => {
    expect(openDefaults(balance)).toEqual({ minBet: "1", maxBet, bank });
  });

  const open = (o: Partial<Parameters<typeof openIssue>[0]> = {}) =>
    openIssue({ minBet: "5", maxBet: "20", bank: "40", balance: 100, ...o });

  it("the open form at its limits", () => {
    expect(open()).toBeNull();
    expect(open({ bank: "100" })).toBeNull();
    expect(open({ bank: "101" })).toEqual({
      field: "bank",
      code: "not_enough_points",
      amount: 100,
    });
    expect(open({ bank: "39" })).toEqual({ field: "bank", code: "bank_too_small", amount: 40 });
    expect(open({ minBet: "20" })).toBeNull();
    expect(open({ minBet: "21" })).toEqual({ field: "maxBet", code: "below_lowest" });
    expect(open({ bank: "1000000000", balance: null })).toBeNull();
    expect(open({ bank: "1000000001", balance: null })).toEqual({
      field: "bank",
      code: "bank_too_big",
    });
    expect(open({ maxBet: "999999999999" })?.code).toBe("bank_too_small");
  });

  it.each(["", "0", "1.5", "-1", "1e3", "99999999999999999999"])(
    "not a whole number: %j",
    (text) => {
      for (const field of ["minBet", "maxBet", "bank"] as const) {
        expect(open({ [field]: text })).toEqual({ field, code: "invalid" });
      }
    },
  );

  it("an empty balance is named for the prefilled bank of 0", () => {
    expect(open({ ...openDefaults(0), balance: 0 })).toEqual({
      field: "bank",
      code: "not_enough_points",
      amount: 0,
    });
  });

  it("spaces around a number are ignored", () => {
    expect(open({ bank: " 40 " })).toBeNull();
  });

  const bet = (text: string, o: Partial<Parameters<typeof betIssue>[0]> = {}) =>
    betIssue({ text, minBet: 5, maxBet: 20, cap: 12, balance: 30, ...o });

  it("the bet form at its limits", () => {
    expect(bet("5")).toBeNull();
    expect(bet("12")).toBeNull();
    expect(bet("x")).toEqual({ code: "invalid" });
    expect(bet("4")).toEqual({ code: "bet_out_of_range" });
    expect(bet("21")).toEqual({ code: "bet_out_of_range" });
    expect(bet("13")).toEqual({ code: "bank_limit", cap: 12 });
    expect(bet("15", { cap: undefined })).toBeNull();
    expect(bet("16", { cap: undefined })).toEqual({ code: "not_enough_points", need: 32 });
    expect(bet("20", { cap: undefined, balance: null })).toBeNull();
  });
});
