import { isBusyAnswer, turnOf } from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer, XidachStatus } from "@/lib/xidach/view";
import type { BattleFailure, BattleResult, Timed } from "../pet-battle/battle-api";
import { READ_TIMEOUT_MS } from "../pet-battle/battle-sync";
import { submitOutcome } from "../points/request-id";
import type { XidachApi } from "./table-api";

/** A draw or stand without an answer is aborted after this long. */
export const PLAY_TIMEOUT_MS = 4000;
/**
 * A press this soon after Draw and Stand appeared, or after a new own card, is not meant for them: the second click of
 * a double click, or the key that sent the bet.
 */
export const PRESS_GUARD_MS = 500;

export type PlayState = {
  busy: { kind: "draw" | "stand"; roundId: string } | null;
  /** Shown only in this round and phase. `unconfirmed`: the answer was lost and the read does not show the result. */
  failure: {
    roundId: string;
    status: XidachStatus;
    cards: number;
    failure: BattleFailure | "unconfirmed";
  } | null;
  /** The round in which the time had ended before the press arrived. */
  timedOut: string | null;
};

export const IDLE_PLAY: PlayState = { busy: null, failure: null, timedOut: null };

/** Refusals that say the round has moved on: the state is read and shown instead. */
const LATE = ["hand_ended", "not_your_turn", "round_gone"];

/** The hand of the caller is over: nothing more can be drawn to it. */
const handOver = (round: RoundView): boolean => turnOf(round) !== "act";

const ownCount = (round: RoundView): number =>
  (round.you === "banker" ? round.banker : round.players.find((h) => h.bet !== undefined))
    ?.cardCount ?? 0;

/**
 * Draw and stand (GAM-15): one request at a time, never sent again by itself. A draw names the number of cards shown
 * when it was pressed (D168), so pressing again after a lost answer never draws twice.
 */
export function createRoundPlay(o: {
  api: Pick<XidachApi, "draw" | "stand" | "mine">;
  /** The member's own round as last read or answered. */
  current: () => RoundView | null;
  onRound: (answer: Timed<XidachAnswer>) => void;
  onMine: (mine: Timed<MyXidachState>) => void;
  /** Something changed on the server: read again, which also sets the next wake-up. */
  onStale: () => void;
  onChange: (state: PlayState) => void;
  now?: () => number;
}) {
  let state = IDLE_PLAY;
  const set = (patch: Partial<PlayState>) => {
    state = { ...state, ...patch };
    o.onChange(state);
  };
  /** The page was left: nothing more is read or changed, the token may be another organization's by now. */
  let disposed = false;
  let abort: AbortController | null = null;
  const now = o.now ?? (() => performance.now());
  /** The buttons on screen, as last offered, and since when. */
  let offered: string | null = null;
  let offeredAt = -Infinity;

  async function send(
    call: (signal: AbortSignal) => Promise<BattleResult<XidachAnswer>>,
  ): Promise<BattleResult<XidachAnswer>> {
    const controller = new AbortController();
    abort = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const silence = new Promise<BattleFailure>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ ok: false, code: "unavailable", status: null });
      }, PLAY_TIMEOUT_MS);
    });
    const r = await Promise.race([call(controller.signal), silence]);
    clearTimeout(timer);
    return r;
  }

  /** The server time of the read; null when it failed. */
  async function readMine(): Promise<string | null> {
    const r = await o.api.mine(AbortSignal.timeout(READ_TIMEOUT_MS));
    if (!r.ok || disposed) return null;
    o.onMine(r.value);
    return r.value.value.serverNow;
  }

  async function run(
    kind: "draw" | "stand",
    roundId: string,
    call: (signal: AbortSignal) => Promise<BattleResult<XidachAnswer>>,
  ) {
    if (state.busy || disposed || now() - offeredAt < PRESS_GUARD_MS) return;
    const pressed = o.current();
    const before = pressed?.id === roundId ? ownCount(pressed) : 0;
    set({ busy: { kind, roundId }, failure: null });
    const r = await send(call);
    if (disposed) return;
    const late = !r.ok && LATE.includes(r.code);
    const lost = !r.ok && !late && !isBusyAnswer(r) && submitOutcome(r) === "unknown";
    /** The server time of the answer or read that shows the round after the press. */
    let at: string | null = null;
    if (r.ok) {
      o.onRound(r.value);
      at = r.value.value.serverNow;
    } else if (late || lost) at = await readMine();
    if (disposed) return;
    const round = o.current();
    const found = round?.id === roundId ? round : null;
    // A draw never ends the hand: one that is over once the phase's time had ended was played by the server. Before
    // that time it is the member's own stand, here or on another device.
    const end = pressed?.id === roundId ? pressed.deadlineAt : null;
    const timeHadEnded = at !== null && end !== null && Date.parse(at) >= Date.parse(end);
    if (kind === "draw" && timeHadEnded && found && handOver(found)) set({ timedOut: roundId });
    // Said only while the press still has no effect.
    const nothing = found !== null && !handOver(found) && ownCount(found) === before;
    const failure = r.ok || late ? null : lost ? (nothing ? ("unconfirmed" as const) : null) : r;
    set({
      busy: null,
      failure:
        failure && found
          ? { roundId, status: found.status, cards: ownCount(found), failure }
          : null,
    });
    o.onStale();
  }

  return {
    draw: (roundId: string, cardCount: number) =>
      run("draw", roundId, (signal) => o.api.draw(roundId, cardCount, signal)),
    stand: (roundId: string) => run("stand", roundId, (signal) => o.api.stand(roundId, signal)),
    /** The buttons on screen now (round, phase and number of own cards); null = none. */
    offer(key: string | null) {
      if (key === offered) return;
      offered = key;
      offeredAt = now();
    },
    attach() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      abort?.abort();
      // A page that is mounted again starts free.
      state = IDLE_PLAY;
    },
  };
}
