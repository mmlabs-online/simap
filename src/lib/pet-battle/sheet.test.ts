import { describe, expect, it } from "vitest";
import { stakeRefusal } from "./gates";
import {
  arenaButton,
  mergeAnswer,
  mergeBattle,
  nextBattleWake,
  resumeIntent,
  sheetFor,
  stakeIssue,
  type SheetIntent,
} from "./sheet";
import type { FighterBattle, MyBattleState, RoomBattleState, SpectatorBattle } from "./view";

const T = "2026-12-23T03:00:00.000Z";
const lan = { memberId: "m-lan", name: "Lan", pet: { key: "pet.cat", name: "Cat" }, hp: 3 };
const minh = { memberId: "m-minh", name: "Minh", pet: { key: "pet.shiba", name: "Shiba" }, hp: 3 };
const waitingFixture: FighterBattle = {
  id: "match",
  roomId: "room",
  status: "open",
  you: "challenger",
  stake: 10,
  pot: 20,
  challenger: minh,
  opponent: null,
  expiresAt: "2026-12-23T03:02:00.000Z",
  round: null,
  past: [],
  result: null,
  yourMove: null,
  opponentReady: false,
  cookies: null,
};
const runningFixture: FighterBattle = {
  ...waitingFixture,
  status: "running",
  opponent: lan,
  expiresAt: null,
  round: { no: 1, opensAt: T, deadlineAt: "2026-12-23T03:00:08.000Z" },
};
const cancelledFixture: FighterBattle = { ...waitingFixture, status: "cancelled", expiresAt: null };
const expiredFixture: FighterBattle = { ...cancelledFixture, status: "expired" };
const finishedFixture: FighterBattle = {
  ...runningFixture,
  status: "finished",
  round: null,
  result: { outcome: "win", winner: "challenger", endedAt: T },
  cookies: 10,
};
const spectatorOpenFixture: SpectatorBattle = {
  id: "match",
  roomId: "room",
  status: "open",
  you: "spectator",
  stake: 10,
  challenger: lan,
  opponent: null,
  expiresAt: "2026-12-23T03:02:00.000Z",
  round: null,
  past: [],
  result: null,
};
const myStateFixture: MyBattleState = {
  serverNow: T,
  enabled: true,
  maxStake: 20,
  dailyLeft: 40,
  balance: 125,
  pet: minh.pet,
  battle: null,
};
const noPetStateFixture: MyBattleState = { ...myStateFixture, pet: null };
const roomStateFixture: RoomBattleState = {
  serverNow: T,
  arena: true,
  enabled: true,
  battle: null,
};

const id = waitingFixture.id;
const roomId = waitingFixture.roomId;

describe("arenaButton", () => {
  const i = { near: true, superAdmin: false, room: roomStateFixture, ownLive: false };
  const withBattle = (battle: typeof roomStateFixture.battle) => ({
    ...i,
    room: { ...roomStateFixture, battle },
  });

  it("near and free: battle; a finished match on the map does not block", () => {
    expect(arenaButton(i)).toBe("battle");
    expect(arenaButton(withBattle(finishedFixture))).toBe("battle");
  });

  it("near and another's open challenge: accept", () => {
    expect(arenaButton(withBattle(spectatorOpenFixture))).toBe("accept");
  });

  it.each([
    ["far", { ...i, near: false }],
    ["a D86 account", { ...i, superAdmin: true }],
    ["no room read", { ...i, room: null }],
    ["battles off", { ...i, room: { ...roomStateFixture, enabled: false } }],
    ["no arena", { ...i, room: { ...roomStateFixture, arena: false } }],
    ["another's match running", withBattle({ ...spectatorOpenFixture, status: "running" })],
    ["the own open challenge", withBattle(waitingFixture)],
    ["an own battle live", { ...i, ownLive: true }],
  ])("null: %s", (_, input) => {
    expect(arenaButton(input)).toBeNull();
  });
});

describe("stakeIssue", () => {
  const limits = { maxStake: 20, dailyLeft: 15, balance: 12 };

  it.each(["", "0", "1.5", "-1", "a"])("invalid: %j", (text) => {
    expect(stakeIssue({ ...limits, text })).toEqual({ code: "invalid" });
  });

  it("above the highest stake, what is left today and the balance", () => {
    expect(stakeIssue({ ...limits, text: "21" })).toEqual({ code: "stake_limit", cap: 20 });
    expect(stakeIssue({ ...limits, text: "16" })).toEqual({
      code: "daily_stake_limit",
      remaining: 15,
    });
    expect(stakeIssue({ ...limits, text: "13" })).toEqual({ code: "not_enough_points" });
  });

  it("the exact limits are allowed, and an unknown balance is not checked", () => {
    expect(stakeIssue({ ...limits, text: "12" })).toBeNull();
    expect(stakeIssue({ maxStake: 20, dailyLeft: 20, balance: 20, text: "20" })).toBeNull();
    expect(stakeIssue({ ...limits, balance: null, text: "15" })).toBeNull();
  });

  it("refuses in the server's order", () => {
    expect(stakeIssue({ maxStake: 5, dailyLeft: 4, balance: 1, text: "9" })).toEqual(
      stakeRefusal({ stake: 9, maxStake: 5, used: 0, dailyCap: 4, balance: 1 }),
    );
  });
});

describe("sheetFor", () => {
  const i = { intent: null, me: myStateFixture, followed: null, room: roomStateFixture };
  const open: SheetIntent = { kind: "open", roomId };
  const accept: SheetIntent = { kind: "accept", roomId, matchId: id };
  const match: SheetIntent = { kind: "match", matchId: id };
  const offered = { ...roomStateFixture, battle: spectatorOpenFixture };

  it("nothing asked: closed", () => {
    expect(sheetFor(i)).toEqual({ kind: "closed" });
  });

  it.each([
    [waitingFixture, "waiting", undefined],
    [runningFixture, "started", undefined],
    [finishedFixture, "ended", "finished"],
    [cancelledFixture, "ended", "cancelled"],
    [expiredFixture, "ended", "expired"],
  ])("a followed match: %o", (followed, kind, reason) => {
    for (const intent of [match, accept]) {
      const sheet = sheetFor({ ...i, intent, followed });
      expect(sheet).toMatchObject(reason ? { kind, reason } : { kind });
    }
  });

  it("a match not read yet: loading", () => {
    expect(sheetFor({ ...i, intent: match })).toEqual({ kind: "loading" });
  });

  it("open: loading, the stake sheet, no pet, or the own challenge found by a read", () => {
    expect(sheetFor({ ...i, intent: open, me: null })).toEqual({ kind: "loading" });
    expect(sheetFor({ ...i, intent: open }).kind).toBe("open");
    expect(sheetFor({ ...i, intent: open, me: noPetStateFixture })).toEqual({ kind: "no-pet" });
    expect(sheetFor({ ...i, intent: open, followed: waitingFixture }).kind).toBe("waiting");
    expect(sheetFor({ ...i, intent: open, followed: finishedFixture }).kind).toBe("open");
    expect(sheetFor({ ...i, intent: open, followed: runningFixture }).kind).toBe("open");
  });

  it("accept: the challenge, no pet, gone or replaced, and accepted by me", () => {
    expect(sheetFor({ ...i, intent: accept, room: offered }).kind).toBe("accept");
    expect(sheetFor({ ...i, intent: accept, room: offered, me: noPetStateFixture })).toEqual({
      kind: "no-pet",
    });
    expect(sheetFor({ ...i, intent: accept, room: null })).toEqual({ kind: "loading" });
    const gone = { kind: "ended", reason: "gone" };
    expect(sheetFor({ ...i, intent: accept })).toEqual(gone);
    const replaced = { ...offered, battle: { ...spectatorOpenFixture, id: "other" } };
    expect(sheetFor({ ...i, intent: accept, room: replaced })).toEqual(gone);
    const taken = { ...offered, battle: { ...spectatorOpenFixture, status: "running" as const } };
    expect(sheetFor({ ...i, intent: accept, room: taken })).toEqual(gone);
    const mine = { ...offered, battle: runningFixture };
    expect(sheetFor({ ...i, intent: accept, room: mine })).toEqual({ kind: "loading" });
  });
});

describe("resume", () => {
  it("the own open challenge on load opens the waiting sheet", () => {
    const me = { ...myStateFixture, battle: waitingFixture };
    const intent = resumeIntent(me);
    expect(intent).toEqual({ kind: "match", matchId: id });
    expect(sheetFor({ intent, me, followed: waitingFixture, room: null }).kind).toBe("waiting");
  });

  it("nothing else does", () => {
    expect(resumeIntent(myStateFixture)).toBeNull();
    expect(resumeIntent({ ...myStateFixture, battle: finishedFixture })).toBeNull();
    expect(resumeIntent({ ...myStateFixture, battle: runningFixture })).toBeNull();
  });
});

describe("mergeBattle", () => {
  const read = (serverNow: string, battle: typeof runningFixture) => ({ serverNow, battle });
  const early = "2026-12-23T03:00:00.000Z";
  const late = "2026-12-23T03:00:01.000Z";
  const round2 = { ...runningFixture.round!, no: 2 };
  const past = [
    {
      no: 1,
      moves: { challenger: "attack" as const, opponent: null },
      damage: { challenger: 0, opponent: 1 },
      resolvedAt: early,
    },
  ];

  it.each([
    ["status", runningFixture, waitingFixture],
    ["round", { ...runningFixture, round: round2 }, runningFixture],
    ["past", { ...runningFixture, past }, runningFixture],
    ["yourMove", { ...runningFixture, yourMove: "guard" as const }, runningFixture],
    ["opponentReady", { ...runningFixture, opponentReady: true }, runningFixture],
  ])("an older answer never moves %s back", (_, newer, older) => {
    const prev = read(early, newer);
    expect(mergeBattle(prev, read(late, older))).toBe(prev);
    const next = read(late, newer);
    expect(mergeBattle(read(early, older), next)).toBe(next);
  });

  it("another match wins only with a later serverNow", () => {
    const other = { ...waitingFixture, id: "other" };
    const prev = read(late, runningFixture);
    expect(mergeBattle(prev, read(early, other))).toBe(prev);
    const next = read("2026-12-23T03:00:02.000Z", other);
    expect(mergeBattle(prev, next)).toBe(next);
    expect(mergeBattle(null, next)).toBe(next);
  });
});

describe("mergeAnswer", () => {
  const read = (battle: typeof runningFixture) => ({ serverNow: T, battle });
  const other = read({ ...waitingFixture, id: "other" });

  it("an ended match gives way to another whatever the times say; a live one does not", () => {
    for (const ended of [cancelledFixture, expiredFixture, finishedFixture]) {
      expect(mergeAnswer(read(ended), other)).toBe(other);
    }
    const live = read(runningFixture);
    expect(mergeAnswer(live, other)).toBe(live);
  });
});

describe("nextBattleWake", () => {
  it("expiry while open, the deadline while running, none when ended", () => {
    expect(nextBattleWake(waitingFixture)).toBe(Date.parse(waitingFixture.expiresAt!));
    expect(nextBattleWake(runningFixture)).toBe(Date.parse(runningFixture.round!.deadlineAt));
    for (const b of [null, cancelledFixture, expiredFixture, finishedFixture]) {
      expect(nextBattleWake(b)).toBeNull();
    }
  });
});
