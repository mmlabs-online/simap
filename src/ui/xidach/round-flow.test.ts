import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeAnswer } from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { BattleFailure, BattleResult } from "../pet-battle/battle-api";
import { createRoundFlow, flowFor, IDLE_FLOW, type FlowState } from "./round-flow";
import * as fx from "./xidach-fixtures";

const ID = fx.FIXTURE_ROUND_ID;
const TERMS = { roomId: fx.FIXTURE_ROOM_ID, minBet: 1, maxBet: 10, bank: 60 };

const empty = fx.viewFixture(fx.LAN.memberId);
const withBet = fx.viewFixture(fx.LAN.memberId, fx.recordFixture(fx.TWO_BETS));
const cancelled = fx.viewFixture(
  fx.LAN.memberId,
  fx.recordFixture([], { status: "cancelled", deadlineAt: null }),
);
const joined = fx.viewFixture(fx.MINH.memberId, fx.recordFixture([{ ...fx.MINH, bet: 5 }]));

const ok = <T>(value: T): BattleResult<T> => ({
  ok: true,
  value: { value, sentAtPerf: 0, receivedAtPerf: 0 },
});
const answer = (round: RoundView) => ok<XidachAnswer>({ serverNow: fx.FIXTURE_NOW, round });
const mine = (round: RoundView | null) => ok<MyXidachState>({ ...fx.myStateFixture, round });
const lost: BattleFailure = { ok: false, code: "unavailable", status: null };
const busy: BattleFailure = { ok: false, code: "unavailable", status: 503, retryAfterS: 1 };
const refuse = (code: string, status = 409): BattleFailure => ({ ok: false, code, status });

type Call = "open" | "bet" | "deal" | "cancel" | "mine";
type Queued = unknown;

/** A flow over a scripted server: each call takes the next answer queued for it (a promise to hold it). */
function setup(script: Partial<Record<Call, Queued[]>>, visible: () => boolean = () => true) {
  const log: string[] = [];
  const bodies: unknown[] = [];
  let state: FlowState = IDLE_FLOW;
  let current: RoundView | null = null;
  let ids = 0;
  const accepted: RoundView[] = [];
  const next = (call: Call, detail = "") => {
    log.push(detail ? `${call} ${detail}` : call);
    const queue = script[call];
    if (!queue?.length) throw new Error(`unexpected ${call}`);
    return Promise.resolve(queue.shift()) as never;
  };
  const flow = createRoundFlow({
    api: {
      open: (i) => {
        bodies.push(i);
        return next("open", i.requestId);
      },
      bet: (_, i) => {
        bodies.push(i);
        return next("bet", i.requestId);
      },
      deal: () => next("deal"),
      cancel: () => next("cancel"),
      mine: () => next("mine"),
    },
    newId: () => `id${(ids += 1)}`,
    current: () => current,
    // Merged as the page does: an answer never moves a round back.
    onRound: (a) => {
      const prev = current && { serverNow: fx.FIXTURE_NOW, round: current };
      current = mergeAnswer(prev, a.value).round;
    },
    onMine: (m) => {
      current = m.value.round;
    },
    onShow: (id) => log.push(`show ${id}`),
    onAccepted: (round) => accepted.push(round),
    onClose: () => log.push("close"),
    onStale: () => {},
    onChange: (s) => {
      state = s;
    },
    isVisible: visible,
  });
  return {
    flow,
    log,
    accepted,
    bodies,
    state: () => state,
    setCurrent: (r: RoundView) => {
      current = r;
    },
  };
}

function held<T>() {
  let release!: (v: T) => void;
  const promise = new Promise<T>((r) => (release = r));
  return { promise, release };
}

const calls = (log: string[], call: string) => log.filter((l) => l.startsWith(call)).length;

describe("lost answers", () => {
  it("locks the fields and sends the same id and body again", async () => {
    const t = setup({ open: [lost, answer(empty)], mine: [mine(null)] });
    await t.flow.open(TERMS);
    expect(t.state().locked).toEqual({ kind: "open", body: { ...TERMS, requestId: "id1" } });
    await t.flow.open({ ...TERMS, bank: 999 });
    expect(t.bodies[1]).toEqual(t.bodies[0]);
    expect(t.log).toContain(`show ${ID}`);
    expect(t.state().locked).toBeNull();
  });

  it("an open found by the read is shown as the server has it", async () => {
    const t = setup({ open: [lost], mine: [mine(empty)] });
    await t.flow.open(TERMS);
    expect(t.log).toEqual(["open id1", "mine", `show ${ID}`]);
    expect(t.state()).toMatchObject({ busy: null, failure: null, locked: null });
  });

  it("the id changes after a definite answer", async () => {
    const t = setup({ open: [refuse("too_far", 422), answer(empty)] });
    await t.flow.open(TERMS);
    expect(t.state().locked).toBeNull();
    await t.flow.open(TERMS);
    expect(t.log).toEqual(["open id1", "open id2", `show ${ID}`]);
  });

  it("a retry may find an ended round: it is shown, and the next open has a new id", async () => {
    const t = setup({ open: [lost, answer(cancelled), answer(empty)], mine: [mine(null)] });
    await t.flow.open(TERMS);
    await t.flow.open(TERMS);
    expect(t.log).toContain(`show ${ID}`);
    await t.flow.open(TERMS);
    expect((t.bodies[2] as { requestId: string }).requestId).not.toBe("id1");
  });

  it("a lost bet is retried with the same id", async () => {
    const t = setup({ bet: [lost, answer(joined)], mine: [mine(null)] });
    await t.flow.bet(ID, 5);
    await t.flow.bet(ID, 9);
    expect(t.bodies[1]).toEqual(t.bodies[0]);
    expect(t.log).toContain(`show ${ID}`);
  });

  it("a lost bet found by the read is shown", async () => {
    const t = setup({ bet: [lost], mine: [mine(joined)] });
    await t.flow.bet(ID, 5);
    expect(t.log.at(-1)).toBe(`show ${ID}`);
    expect(t.state().locked).toBeNull();
  });

  it("a busy table is a refusal that keeps the request id and reads nothing", async () => {
    const t = setup({ bet: [busy, answer(joined)] });
    await t.flow.bet(ID, 5);
    expect(t.state()).toMatchObject({ busy: null, locked: null, failure: busy });
    await t.flow.bet(ID, 7);
    expect(t.bodies).toEqual([
      { requestId: expect.any(String), bet: 5 },
      { requestId: (t.bodies[0] as { requestId: string }).requestId, bet: 7 },
    ]);
  });

  it.each([busy, refuse("too_many_xidach_requests", 429)])(
    "a retry that wrote nothing ($code) keeps the lock",
    async (failure) => {
      const t = setup({ bet: [lost, failure], mine: [mine(null)] });
      await t.flow.bet(ID, 5);
      await t.flow.bet(ID, 9);
      expect(t.state().locked).toMatchObject({ kind: "bet", body: { bet: 5 } });
    },
  );

  it("already playing reads the own round", async () => {
    const t = setup({ open: [refuse("already_playing")], mine: [mine(joined)] });
    await t.flow.open(TERMS);
    expect(t.log).toEqual(["open id1", "mine"]);
  });
});

describe("close in flight", () => {
  it("an open closed before the answer is cancelled", async () => {
    const h = held<unknown>();
    const t = setup({ open: [h.promise], cancel: [answer(cancelled)] });
    const opening = t.flow.open(TERMS);
    t.flow.sheetClosed();
    h.release(answer(empty));
    await opening;
    expect(t.log).toEqual(["open id1", "cancel"]);
    expect(t.state().busy).toBeNull();
  });

  it.each([
    ["in the answer", withBet, null],
    ["in a read that came before the answer", empty, withBet],
  ])("is kept when there is a bet already %s", async (_, first, read) => {
    const h = held<unknown>();
    const t = setup({ open: [h.promise] });
    const opening = t.flow.open(TERMS);
    t.flow.sheetClosed();
    if (read) t.setCurrent(read);
    h.release(answer(first));
    await opening;
    expect(calls(t.log, "cancel")).toBe(0);
  });

  it("closed, then the answer lost: one read, and the empty round is cancelled", async () => {
    const h = held<unknown>();
    const t = setup({ open: [h.promise], mine: [mine(empty)], cancel: [answer(cancelled)] });
    const opening = t.flow.open(TERMS);
    t.flow.sheetClosed();
    h.release(lost);
    await opening;
    expect(t.log).toEqual(["open id1", "mine", "cancel"]);
  });

  it("closed after a lost open: one read, and the empty round is cancelled", async () => {
    const t = setup({
      open: [lost],
      mine: [mine(null), mine(empty)],
      cancel: [answer(cancelled)],
    });
    await t.flow.open(TERMS);
    t.flow.sheetClosed();
    await new Promise((r) => setTimeout(r));
    expect(t.log).toEqual(["open id1", "mine", "mine", "cancel"]);
  });

  it("a bet closed in flight is never cancelled", async () => {
    const h = held<unknown>();
    const t = setup({ bet: [h.promise] });
    const betting = t.flow.bet(ID, 5);
    t.flow.sheetClosed();
    h.release(answer(joined));
    await betting;
    expect(calls(t.log, "cancel")).toBe(0);
    expect(calls(t.log, "show")).toBe(0);
  });

  it("the waiting sheet closed before the open answered cancels once", async () => {
    const h = held<unknown>();
    const c = held<unknown>();
    const t = setup({ open: [h.promise], cancel: [c.promise] });
    const opening = t.flow.open(TERMS);
    const cancelling = t.flow.cancel(ID);
    h.release(answer(empty));
    await opening;
    expect(t.state().busy).toBe("cancel");
    c.release(answer(cancelled));
    await cancelling;
    expect(calls(t.log, "cancel")).toBe(1);
    expect(t.log).toContain("close");
    expect(calls(t.log, "show")).toBe(0);
  });
});

describe("a lost answer whose read fails too", () => {
  afterEach(() => void vi.useRealTimers());
  const offline = [lost, lost, lost];

  it.each([
    ["open", (t: ReturnType<typeof setup>) => t.flow.open(TERMS), joined],
    ["bet", (t: ReturnType<typeof setup>) => t.flow.bet(ID, 5), joined],
  ] as const)(
    "%s: reads again, with the sheet closed, until one read succeeds",
    async (call, send, found) => {
      vi.useFakeTimers();
      const t = setup({ [call]: [lost], mine: [...offline, mine(found)] });
      await send(t);
      t.flow.sheetClosed();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls(t.log, "mine")).toBe(4);
      expect(calls(t.log, "cancel")).toBe(0);
    },
  );

  it("backs off, the last delay repeating", async () => {
    vi.useFakeTimers();
    const t = setup({ bet: [lost], mine: Array.from({ length: 9 }, () => lost) });
    await t.flow.bet(ID, 5);
    for (const [ms, reads] of [
      [999, 1],
      [1, 2],
      [2000, 3],
      [4000, 4],
      [8000, 5],
      [10_000, 6],
      [10_000, 7],
    ] as const) {
      await vi.advanceTimersByTimeAsync(ms);
      expect(calls(t.log, "mine")).toBe(reads);
    }
  });

  it("cancels the empty round a closed lost open turns out to have made", async () => {
    vi.useFakeTimers();
    const t = setup({
      open: [lost],
      mine: [lost, lost, mine(empty)],
      cancel: [answer(cancelled)],
    });
    await t.flow.open(TERMS);
    t.flow.sheetClosed();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.log).toEqual(["open id1", "mine", "mine", "mine", "cancel"]);
  });

  it("does the same when the sheet was closed before the answer", async () => {
    vi.useFakeTimers();
    const h = held<unknown>();
    const t = setup({ open: [h.promise], mine: [lost, mine(empty)], cancel: [answer(cancelled)] });
    const opening = t.flow.open(TERMS);
    t.flow.sheetClosed();
    h.release(lost);
    await opening;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.log).toEqual(["open id1", "mine", "mine", "cancel"]);
  });

  it("does not cancel under a member who is back at the table", async () => {
    vi.useFakeTimers();
    const t = setup({ open: [lost], mine: [lost, lost, mine(empty)] });
    await t.flow.open(TERMS);
    t.flow.sheetClosed();
    t.flow.reset();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls(t.log, "cancel")).toBe(0);
  });

  it("does not cancel a round opened after the sheet was closed during the read", async () => {
    vi.useFakeTimers();
    const read = held<unknown>();
    const second = held<unknown>();
    const t = setup({ open: [lost, second.promise], mine: [read.promise, mine(empty)] });
    const first = t.flow.open(TERMS);
    await vi.advanceTimersByTimeAsync(0);
    t.flow.sheetClosed();
    t.flow.reset();
    read.release(lost);
    await first;
    void t.flow.open({ ...TERMS, bank: 100 });
    await vi.advanceTimersByTimeAsync(1500);
    expect(calls(t.log, "mine")).toBe(2);
    expect(calls(t.log, "cancel")).toBe(0);
  });

  it("stops when the page is left", async () => {
    vi.useFakeTimers();
    const t = setup({ bet: [lost], mine: [lost] });
    await t.flow.bet(ID, 5);
    t.flow.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls(t.log, "mine")).toBe(1);
  });
});

describe("an open cancelled while in flight", () => {
  it("leaves the next open a new request, which the late answer does not disturb", async () => {
    const first = held<unknown>();
    const second = held<unknown>();
    const t = setup({
      open: [first.promise, second.promise],
      cancel: [answer(cancelled)],
      mine: [mine(null)],
    });
    const one = t.flow.open(TERMS);
    await t.flow.cancel(ID);
    const two = t.flow.open({ ...TERMS, bank: 100 });
    const [a, b] = t.bodies as { requestId: string }[];
    expect(b!.requestId).not.toBe(a!.requestId);
    first.release(lost);
    await one;
    expect(t.state()).toMatchObject({ busy: "open", failure: null, locked: null });
    second.release(lost);
    await two;
    expect(t.state().locked).toMatchObject({ body: { bank: 100, requestId: b!.requestId } });
  });
});

describe("cancel and deal", () => {
  it("closes on success", async () => {
    const t = setup({ cancel: [answer(cancelled)] });
    await t.flow.cancel(ID);
    expect(t.log).toEqual(["cancel", "close"]);
    expect(t.state().busy).toBeNull();
  });

  it("a first bet wins the race: the sheet stays with the refusal", async () => {
    const t = setup({ cancel: [refuse("round_has_bets")], mine: [mine(withBet)] });
    await t.flow.cancel(ID);
    expect(t.log).toEqual(["cancel", "mine"]);
    expect(t.state().failure?.code).toBe("round_has_bets");
  });

  it("a lost cancel is sent twice at most, then the sheet closes", async () => {
    const t = setup({ cancel: [lost, lost], mine: [mine(empty)] });
    await t.flow.cancel(ID);
    expect(t.log).toEqual(["cancel", "cancel", "mine", "close"]);
  });

  it("another refusal keeps the sheet", async () => {
    const t = setup({ cancel: [refuse("not_allowed", 422)], mine: [mine(empty)] });
    await t.flow.cancel(ID);
    expect(t.log).not.toContain("close");
    expect(t.state().failure?.code).toBe("not_allowed");
  });

  it("deals, and a repeat is fine", async () => {
    const dealt = { ...withBet, status: "players" as const };
    const t = setup({ deal: [answer(dealt), answer(dealt)] });
    await t.flow.deal(ID);
    await t.flow.deal(ID);
    expect(t.state()).toMatchObject({ busy: null, failure: null, locked: null });
  });

  it("a lost deal reads and frees the button; `no_bets` and a busy table are shown", async () => {
    const t = setup({ deal: [lost, refuse("no_bets"), busy], mine: [mine(withBet)] });
    await t.flow.deal(ID);
    expect(t.state().busy).toBeNull();
    expect(t.log).toEqual(["deal", "mine"]);
    await t.flow.deal(ID);
    expect(t.state().failure?.code).toBe("no_bets");
    await t.flow.deal(ID);
    expect(t.state().failure).toBe(busy);
  });
});

describe("dispose", () => {
  it("cancels an own round without a bet once, and none with one", () => {
    const a = setup({ cancel: [answer(cancelled)] });
    a.setCurrent(empty);
    a.flow.dispose();
    expect(a.log).toEqual(["cancel"]);
    const b = setup({});
    b.setCurrent(withBet);
    b.flow.dispose();
    expect(b.log).toEqual([]);
  });

  it("starts no cancel for a late successful open: the token may be another organization's", async () => {
    const h = held<unknown>();
    const t = setup({ open: [h.promise] });
    const opening = t.flow.open(TERMS);
    t.flow.dispose();
    h.release(answer(empty));
    await opening;
    expect(t.log).toEqual(["open id1"]);
  });

  it("starts no read after it", async () => {
    const h = held<unknown>();
    const t = setup({ open: [h.promise] });
    const opening = t.flow.open(TERMS);
    t.flow.dispose();
    h.release(lost);
    await opening;
    expect(t.log).toEqual(["open id1"]);
  });

  it("works again once attached (React runs effects twice in development)", async () => {
    const t = setup({ open: [lost], mine: [mine(null)] });
    t.flow.dispose();
    t.flow.attach();
    await t.flow.open(TERMS);
    expect(t.log).toEqual(["open id1", "mine"]);
  });
});

const OTHER = "00000000-0000-4000-8000-0000000000a2";

describe("a request belongs to its own room and round", () => {
  const here = (roomId: string | null, roundId: string | null = null) => ({ roomId, roundId });

  it("shows what was sent while it is unanswered, only where it was sent from", async () => {
    const h = held<unknown>();
    const t = setup({ open: [h.promise] });
    void t.flow.open(TERMS);
    t.flow.sheetClosed();
    t.flow.reset();
    expect(flowFor(t.state(), here(TERMS.roomId)).pending).toMatchObject({ body: { bank: 60 } });
    expect(flowFor(t.state(), here(OTHER))).toMatchObject({
      pending: null,
      busy: null,
      blocked: true,
    });
  });

  it("a lock and its failure stay with their room; another room sends a new request", async () => {
    const h = held<unknown>();
    const t = setup({ open: [h.promise, lost], mine: [mine(null), mine(null)] });
    const first = t.flow.open(TERMS);
    t.flow.sheetClosed();
    t.flow.reset();
    h.release(lost);
    await first;
    expect(flowFor(t.state(), here(OTHER))).toMatchObject({
      locked: null,
      failure: null,
      pending: null,
      blocked: false,
    });
    await t.flow.open({ ...TERMS, roomId: OTHER, bank: 80 });
    const [a, b] = t.bodies as { requestId: string; bank: number; roomId: string }[];
    expect(b).toMatchObject({ roomId: OTHER, bank: 80 });
    expect(b!.requestId).not.toBe(a!.requestId);
  });

  it("a locked bet shows and is sent again only in its round", async () => {
    const t = setup({ bet: [lost, answer(joined)], mine: [mine(null)] });
    await t.flow.bet("other-round", 20);
    expect(flowFor(t.state(), here(null, ID))).toMatchObject({ locked: null, failure: null });
    expect(flowFor(t.state(), here(null, "other-round")).locked).toMatchObject({ kind: "bet" });
    await t.flow.bet(ID, 5);
    expect(t.bodies[1]).toMatchObject({ bet: 5 });
    expect((t.bodies[1] as { requestId: string }).requestId).not.toBe(
      (t.bodies[0] as { requestId: string }).requestId,
    );
  });
});

describe("the repeated read", () => {
  afterEach(() => void vi.useRealTimers());

  it("waits while the tab is hidden and goes on when it is shown", async () => {
    vi.useFakeTimers();
    let visible = true;
    const t = setup({ bet: [lost], mine: [lost, mine(joined)] }, () => visible);
    await t.flow.bet(ID, 5);
    visible = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls(t.log, "mine")).toBe(1);
    t.flow.visible();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls(t.log, "mine")).toBe(2);
    t.flow.visible();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls(t.log, "mine")).toBe(2);
  });

  it.each([
    refuse("forbidden", 403),
    refuse("unauthenticated", 401),
    { ok: false as const, code: "member_deactivated", status: null },
  ])("stops after $code", async (refusal) => {
    vi.useFakeTimers();
    const t = setup({ bet: [lost], mine: [lost, refusal] });
    await t.flow.bet(ID, 5);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls(t.log, "mine")).toBe(2);
  });
});

describe("onAccepted: the walk to the chair (GAM-16)", () => {
  const playing = fx.viewFixture(fx.MINH.memberId, fx.recordFixture([{ ...fx.MINH, bet: 5 }]));
  const ids = (t: ReturnType<typeof setup>) => t.accepted.map((r) => r.id);
  afterEach(() => vi.useRealTimers());

  it.each([
    ["an open", { open: [answer(empty)] }, "open"],
    ["a re-sent open", { open: [lost, answer(empty)], mine: [mine(null)] }, "open twice"],
    ["an open found by the read", { open: [lost], mine: [mine(empty)] }, "open"],
    ["a bet", { bet: [answer(playing)] }, "bet"],
    ["a re-sent bet", { bet: [lost, answer(playing)], mine: [mine(null)] }, "bet twice"],
    ["a bet found by the read", { bet: [lost], mine: [mine(playing)] }, "bet"],
  ])("%s fires once", async (_name, script, how) => {
    const t = setup(script);
    const send = () => (how.startsWith("open") ? t.flow.open(TERMS) : t.flow.bet(ID, 5));
    await send();
    if (how.endsWith("twice")) await send();
    expect(ids(t)).toEqual([ID]);
  });

  it("once per round, also when the same round is answered again", async () => {
    const t = setup({ open: [answer(empty), answer(empty)] });
    await t.flow.open(TERMS);
    await t.flow.open(TERMS);
    expect(ids(t)).toEqual([ID]);
  });

  it("an answer recovered by the repeated read, with the sheet closed, fires", async () => {
    vi.useFakeTimers();
    const t = setup({ bet: [lost], mine: [lost, mine(playing)] });
    await t.flow.bet(ID, 5);
    t.flow.sheetClosed();
    expect(ids(t)).toEqual([]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(ids(t)).toEqual([ID]);
  });

  it("the sixth bet, already dealt or finished, still fires", async () => {
    const dealt = fx.viewFixture(
      fx.MINH.memberId,
      fx.dealtFixture({ status: "finished", players: 6 }),
    );
    const t = setup({ bet: [answer(dealt)] });
    await t.flow.bet(ID, 5);
    expect(ids(t)).toEqual([ID]);
  });

  it("a bet whose sheet closed in flight fires", async () => {
    const wait = held<BattleResult<XidachAnswer>>();
    const t = setup({ bet: [wait.promise] });
    const sending = t.flow.bet(ID, 5);
    t.flow.sheetClosed();
    wait.release(answer(playing));
    await sending;
    expect(ids(t)).toEqual([ID]);
  });

  it("a refused open or bet does not fire", async () => {
    const t = setup({
      open: [refuse("not_checked_in_here")],
      bet: [refuse("not_checked_in")],
    });
    await t.flow.open(TERMS);
    await t.flow.bet(ID, 5);
    expect(ids(t)).toEqual([]);
  });

  it("an open cancelled meanwhile, or an empty round being withdrawn, does not fire", async () => {
    const wait = held<BattleResult<XidachAnswer>>();
    const t = setup({ open: [wait.promise], cancel: [answer(cancelled)] });
    const opening = t.flow.open(TERMS);
    await t.flow.cancel(ID);
    wait.release(answer(empty));
    await opening;
    expect(ids(t)).toEqual([]);

    const closed = held<BattleResult<XidachAnswer>>();
    const u = setup({ open: [closed.promise], cancel: [answer(cancelled)] });
    const sending = u.flow.open(TERMS);
    u.flow.sheetClosed();
    closed.release(answer(empty));
    await sending;
    expect(ids(u)).toEqual([]);

    const v = setup({ open: [lost], mine: [mine(empty)], cancel: [answer(cancelled)] });
    const lostOpen = v.flow.open(TERMS);
    v.flow.sheetClosed();
    await lostOpen;
    expect(ids(v)).toEqual([]);
  });

  it("a cancelled round returned by a re-send does not fire", async () => {
    const t = setup({ open: [answer(cancelled)] });
    await t.flow.open(TERMS);
    expect(ids(t)).toEqual([]);
  });

  it("another tab's bet, read after a refusal of this one, does not fire", async () => {
    const t = setup({ bet: [refuse("already_playing")], mine: [mine(playing)] });
    await t.flow.bet(ID, 5);
    expect(calls(t.log, "mine")).toBe(1);
    expect(ids(t)).toEqual([]);
  });

  it.each([
    ["another round the viewer plays in", { ...playing, id: "other-round" }],
    ["the same round without the viewer", { ...playing, you: "spectator" as const }],
  ])("a lost bet: the read finds %s, no walk", async (_name, found) => {
    const t = setup({ bet: [lost], mine: [mine(found)] });
    await t.flow.bet(ID, 5);
    expect(calls(t.log, "mine")).toBe(1);
    expect(ids(t)).toEqual([]);
  });

  it("a lost open: the read finds an own round of another room, no walk", async () => {
    const t = setup({ open: [lost], mine: [mine({ ...empty, roomId: "other-room" })] });
    await t.flow.open(TERMS);
    expect(calls(t.log, "mine")).toBe(1);
    expect(ids(t)).toEqual([]);
  });

  it("a lost open cancelled during the read does not fire", async () => {
    const wait = held<BattleResult<MyXidachState>>();
    const t = setup({ open: [lost], mine: [wait.promise], cancel: [answer(cancelled)] });
    const sending = t.flow.open(TERMS);
    await vi.waitFor(() => expect(calls(t.log, "mine")).toBe(1));
    await t.flow.cancel(ID);
    wait.release(mine(withBet));
    await sending;
    expect(ids(t)).toEqual([]);
  });

  it("a lost open closed during the read, the round still empty: withdrawn, no walk", async () => {
    const wait = held<BattleResult<MyXidachState>>();
    const t = setup({ open: [lost], mine: [wait.promise], cancel: [answer(cancelled)] });
    const sending = t.flow.open(TERMS);
    await vi.waitFor(() => expect(calls(t.log, "mine")).toBe(1));
    t.flow.sheetClosed();
    wait.release(mine(empty));
    await sending;
    expect(calls(t.log, "cancel")).toBe(1);
    expect(ids(t)).toEqual([]);
  });

  it("a locked bet whose sheet is closed fires once when the read then finds the round", async () => {
    const t = setup({ bet: [lost], mine: [mine(null), mine(playing)] });
    await t.flow.bet(ID, 5);
    expect(ids(t)).toEqual([]);
    t.flow.sheetClosed();
    await vi.waitFor(() => expect(ids(t)).toEqual([ID]));
  });

  it("nothing fires after the page is left", async () => {
    const wait = held<BattleResult<XidachAnswer>>();
    const t = setup({ bet: [wait.promise] });
    const sending = t.flow.bet(ID, 5);
    t.flow.dispose();
    wait.release(answer(playing));
    await sending;
    expect(ids(t)).toEqual([]);
  });
});
