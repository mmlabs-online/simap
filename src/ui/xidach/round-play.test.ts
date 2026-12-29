import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeAnswer } from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { BattleFailure, BattleResult } from "../pet-battle/battle-api";
import {
  createRoundPlay,
  IDLE_PLAY,
  PLAY_TIMEOUT_MS,
  PRESS_GUARD_MS,
  type PlayState,
} from "./round-play";
import * as fx from "./xidach-fixtures";

const ID = fx.FIXTURE_ROUND_ID;
const round = (o: Parameters<typeof fx.dealtFixture>[0] = {}) =>
  fx.viewFixture(fx.MINH.memberId, fx.dealtFixture(o));
const two = round({ mine: ["2S", "3H"] });
const three = round({ mine: ["2S", "3H", "4D"] });
const stood = round({ mine: ["10S", "7H"], ended: true });
const sixteen = round({ mine: ["10S", "7H"] });
/** The players' time ran out: the banker's 30 s count from its end. */
const timedOut = round({ status: "banker", mine: ["2S", "3H", "4D", "9C"], left: 62 });

const ok = <T>(value: T): BattleResult<T> => ({
  ok: true,
  value: { value, sentAtPerf: 0, receivedAtPerf: 0 },
});
/** The players' time of the fixtures ends 32 s after `FIXTURE_NOW`. */
const AFTER = "2026-12-29T03:00:33.000Z";
const answer = (r: RoundView, serverNow = fx.FIXTURE_NOW) =>
  ok<XidachAnswer>({ serverNow, round: r });
const mine = (r: RoundView, serverNow = fx.FIXTURE_NOW) =>
  ok<MyXidachState>({ ...fx.myStateFixture, serverNow, round: r });
const lost: BattleFailure = { ok: false, code: "unavailable", status: null };
const busy: BattleFailure = { ok: false, code: "unavailable", status: 503, retryAfterS: 1 };
const refuse = (code: string): BattleFailure => ({ ok: false, code, status: 409 });

function setup(shown: RoundView, script: Partial<Record<"draw" | "stand" | "mine", unknown[]>>) {
  const log: string[] = [];
  let current: RoundView | null = shown;
  let state: PlayState = IDLE_PLAY;
  const signals: AbortSignal[] = [];
  const clock = { ms: 0 };
  const next = (call: "draw" | "stand" | "mine", detail = "") => {
    log.push(detail ? `${call} ${detail}` : call);
    const queue = script[call];
    if (!queue?.length) throw new Error(`unexpected ${call}`);
    return Promise.resolve(queue.shift()) as never;
  };
  const play = createRoundPlay({
    api: {
      draw: (_, count, signal) => {
        signals.push(signal!);
        return next("draw", String(count));
      },
      stand: () => next("stand"),
      mine: () => next("mine"),
    },
    current: () => current,
    onRound: (a) => {
      const prev = current && { serverNow: fx.FIXTURE_NOW, round: current };
      current = mergeAnswer(prev, a.value).round;
    },
    onMine: (m) => {
      current = m.value.round;
    },
    onStale: () => {},
    onChange: (s) => {
      state = s;
    },
    now: () => clock.ms,
  });
  return { clock, play, log, signals, state: () => state, current: () => current! };
}

function held<T>() {
  let release!: (v: T) => void;
  const promise = new Promise<T>((r) => (release = r));
  return { promise, release };
}

afterEach(() => void vi.useRealTimers());

describe("draw", () => {
  it("names the cards shown at the press and ignores a second press in flight", async () => {
    const h = held<unknown>();
    const t = setup(two, { draw: [h.promise] });
    const drawing = t.play.draw(ID, 2);
    void t.play.draw(ID, 3);
    void t.play.stand(ID);
    expect(t.state().busy).toEqual({ kind: "draw", roundId: ID });
    h.release(answer(three));
    await drawing;
    expect(t.log).toEqual(["draw 2"]);
    expect(t.state()).toEqual(IDLE_PLAY);
    expect(t.current().players[0]!.cardCount).toBe(3);
  });

  it("a lost draw that landed is read and says nothing", async () => {
    const t = setup(two, { draw: [lost], mine: [mine(three)] });
    await t.play.draw(ID, 2);
    expect(t.log).toEqual(["draw 2", "mine"]);
    expect(t.state()).toEqual(IDLE_PLAY);
  });

  it("a lost draw that did not land is not sent again by itself", async () => {
    const t = setup(two, { draw: [lost], mine: [mine(two)] });
    await t.play.draw(ID, 2);
    expect(t.log).toEqual(["draw 2", "mine"]);
    expect(t.state().failure?.failure).toBe("unconfirmed");
  });

  it("with the read failed too, the next press sends the same count", async () => {
    const t = setup(two, { draw: [lost, answer(three)], mine: [lost] });
    await t.play.draw(ID, 2);
    await t.play.draw(ID, 2);
    expect(t.log).toEqual(["draw 2", "mine", "draw 2"]);
    expect(t.current().players[0]!.cardCount).toBe(3);
  });

  it("an answer older than the shown hand takes no card away", async () => {
    const t = setup(three, { draw: [answer(two)] });
    await t.play.draw(ID, 3);
    expect(t.current().players[0]!.cardCount).toBe(3);
  });

  it.each(["hand_ended", "not_your_turn", "round_gone"])(
    "%s: reads, and says the time was up when the hand is over",
    async (code) => {
      const t = setup(two, { draw: [refuse(code)], mine: [mine(timedOut, AFTER)] });
      await t.play.draw(ID, 2);
      expect(t.log).toEqual(["draw 2", "mine"]);
      expect(t.state()).toEqual({ busy: null, failure: null, timedOut: ID });
    },
  );

  it("says so too when the server played the hand: answered 200, or lost and read", async () => {
    const a = setup(two, { draw: [answer(timedOut, AFTER)] });
    await a.play.draw(ID, 2);
    expect(a.state().timedOut).toBe(ID);
    const b = setup(two, { draw: [lost], mine: [mine(timedOut, AFTER)] });
    await b.play.draw(ID, 2);
    expect(b.state().timedOut).toBe(ID);
  });

  it("an own stand before the time ended is not a time-out", async () => {
    // A stand that landed unseen, or one on another device.
    const t = setup(sixteen, { draw: [answer(stood), refuse("hand_ended")], mine: [mine(stood)] });
    await t.play.draw(ID, 2);
    expect(t.state().timedOut).toBeNull();
  });

  it("a phase that ended early is not a time-out, also when read after its old end", async () => {
    // Stood on another device; the others' stands started the banker's turn before the players' time was up.
    const early = round({ status: "banker", mine: ["10S", "7H"], left: 50 });
    const t = setup(sixteen, { draw: [lost], mine: [mine(early, AFTER)] });
    await t.play.draw(ID, 2);
    expect(t.state().timedOut).toBeNull();
  });

  it("a busy table is a refusal and reads nothing", async () => {
    const t = setup(two, { draw: [busy] });
    await t.play.draw(ID, 2);
    expect(t.log).toEqual(["draw 2"]);
    expect(t.state().failure?.failure).toBe(busy);
  });

  it("gives up after the timeout, aborts the request and reads", async () => {
    vi.useFakeTimers();
    const t = setup(two, { draw: [held().promise], mine: [mine(two)] });
    const drawing = t.play.draw(ID, 2);
    await vi.advanceTimersByTimeAsync(PLAY_TIMEOUT_MS);
    await drawing;
    expect(t.signals[0]!.aborted).toBe(true);
    expect(t.log).toEqual(["draw 2", "mine"]);
    expect(t.state().busy).toBeNull();
  });
});

describe("stand", () => {
  it("a repeat is fine and says nothing", async () => {
    const t = setup(sixteen, { stand: [answer(stood), answer(stood)] });
    await t.play.stand(ID);
    await t.play.stand(ID);
    expect(t.state()).toEqual(IDLE_PLAY);
  });

  it("a lost stand is read; unconfirmed only while the hand still plays", async () => {
    const t = setup(sixteen, { stand: [lost, lost], mine: [mine(sixteen), mine(stood)] });
    await t.play.stand(ID);
    expect(t.state().failure?.failure).toBe("unconfirmed");
    await t.play.stand(ID);
    expect(t.state()).toEqual(IDLE_PLAY);
  });
});

describe("leaving the page", () => {
  it("reads and changes nothing after it, a late answer included", async () => {
    const h = held<unknown>();
    const t = setup(two, { draw: [h.promise] });
    const drawing = t.play.draw(ID, 2);
    t.play.dispose();
    h.release(lost);
    await drawing;
    await t.play.stand(ID);
    expect(t.log).toEqual(["draw 2"]);
    expect(t.signals[0]!.aborted).toBe(true);
  });
});

describe("a press right after the buttons change", () => {
  it("is dropped after they appear and after a new card, not after the pause", async () => {
    const t = setup(two, { draw: [answer(three), answer(three)] });
    t.play.offer("r:players:2");
    t.clock.ms = PRESS_GUARD_MS - 1;
    await t.play.draw(ID, 2);
    await t.play.stand(ID);
    expect(t.log).toEqual([]);
    expect(t.state()).toEqual(IDLE_PLAY);
    t.clock.ms = PRESS_GUARD_MS;
    await t.play.draw(ID, 2);
    // The new card is on screen: the second click of a double click.
    t.play.offer("r:players:3");
    t.clock.ms += 100;
    await t.play.draw(ID, 3);
    await t.play.stand(ID);
    expect(t.log).toEqual(["draw 2"]);
    t.clock.ms += PRESS_GUARD_MS;
    await t.play.draw(ID, 3);
    expect(t.log).toEqual(["draw 2", "draw 3"]);
  });

  it("the same buttons offered again start no new pause; gone and back they do", async () => {
    const t = setup(two, { draw: [answer(three)] });
    t.play.offer("a");
    t.clock.ms = PRESS_GUARD_MS;
    t.play.offer("a");
    await t.play.draw(ID, 2);
    expect(t.log).toEqual(["draw 2"]);
    t.play.offer(null);
    t.play.offer("a");
    await t.play.draw(ID, 2);
    expect(t.log).toEqual(["draw 2"]);
  });
});
