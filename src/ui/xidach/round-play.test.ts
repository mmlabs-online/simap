import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeAnswer } from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { BattleFailure, BattleResult } from "../pet-battle/battle-api";
import { createRoundPlay, IDLE_PLAY, PLAY_TIMEOUT_MS, type PlayState } from "./round-play";
import * as fx from "./xidach-fixtures";

const ID = fx.FIXTURE_ROUND_ID;
const round = (o: Parameters<typeof fx.dealtFixture>[0] = {}) =>
  fx.viewFixture(fx.MINH.memberId, fx.dealtFixture(o));
const two = round({ mine: ["2S", "3H"] });
const three = round({ mine: ["2S", "3H", "4D"] });
const stood = round({ mine: ["10S", "7H"], ended: true });
const sixteen = round({ mine: ["10S", "7H"] });
const timedOut = round({ status: "banker", mine: ["2S", "3H", "4D", "9C"] });

const ok = <T>(value: T): BattleResult<T> => ({
  ok: true,
  value: { value, sentAtPerf: 0, receivedAtPerf: 0 },
});
const answer = (r: RoundView) => ok<XidachAnswer>({ serverNow: fx.FIXTURE_NOW, round: r });
const mine = (r: RoundView) => ok<MyXidachState>({ ...fx.myStateFixture, round: r });
const lost: BattleFailure = { ok: false, code: "unavailable", status: null };
const busy: BattleFailure = { ok: false, code: "unavailable", status: 503, retryAfterS: 1 };
const refuse = (code: string): BattleFailure => ({ ok: false, code, status: 409 });

function setup(shown: RoundView, script: Partial<Record<"draw" | "stand" | "mine", unknown[]>>) {
  const log: string[] = [];
  let current: RoundView | null = shown;
  let state: PlayState = IDLE_PLAY;
  const signals: AbortSignal[] = [];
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
  });
  return { play, log, signals, state: () => state, current: () => current! };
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
      const t = setup(two, { draw: [refuse(code)], mine: [mine(timedOut)] });
      await t.play.draw(ID, 2);
      expect(t.log).toEqual(["draw 2", "mine"]);
      expect(t.state()).toEqual({ busy: null, failure: null, timedOut: ID });
    },
  );

  it("says so too when the server played the hand and answered 200", async () => {
    const t = setup(two, { draw: [answer(timedOut)] });
    await t.play.draw(ID, 2);
    expect(t.state().timedOut).toBe(ID);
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
