import { serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import type { PetMove } from "@/lib/pet-battle/rules";
import type { BattleAnswer, FighterBattle } from "@/lib/pet-battle/view";
import { submitOutcome } from "../points/request-id";
import type { BattleApi, BattleResult, Timed } from "./battle-api";

/** A move or give-up request with no answer after this long is aborted, so it cannot use up a round. */
export const PLAY_TIMEOUT_MS = 4000;
/** The pause before a request with a lost answer is sent again. */
export const RESEND_MS = 500;
const GIVE_UP_TRIES = 5;
/** The 429 of *Requests at once*: nothing was written, so the request is sent again like a lost one. */
const BUSY = "too_many_battle_requests";
/** Past the opening instant, for a tap that was a little early. */
const EARLY_MARGIN_MS = 100;

export type PlayState = {
  /** The choice sent in one round; it counts only while that round is the open one. */
  pick: { matchId: string; round: number; move: PetMove } | null;
  /** Why the choice of a round did not count. */
  note: { matchId: string; round: number; kind: "late" | "failed" | "unsent" } | null;
  giveUp: { matchId: string; step: "asking" | "sending" | "failed" } | null;
};

export const IDLE_PLAY: PlayState = { pick: null, note: null, giveUp: null };

/**
 * Choosing a move and giving up (GAM-10). It lives with the page, not the sheet. Sending the same move again is safe:
 * the server returns the first result. Nothing is ever given up without the confirmation.
 */
export function createPlayFlow(o: {
  api: Pick<BattleApi, "move" | "giveUp" | "one">;
  /** The member's own match as last read, with the server clock of that read. */
  current: () => { battle: FighterBattle; clock: ServerClock } | null;
  perfNow: () => number;
  onBattle: (answer: Timed<BattleAnswer>) => void;
  /** Read again. */
  onStale: () => void;
  onChange: (state: PlayState) => void;
}) {
  let state = IDLE_PLAY;
  const set = (patch: Partial<PlayState>) => {
    state = { ...state, ...patch };
    o.onChange(state);
  };
  /** `stop` makes every request in flight stale; a new choice makes the older one stale. */
  let generation = 0;
  let choice = 0;

  const serverNow = (): number => {
    const c = o.current();
    return c ? serverNowMs(c.clock, o.perfNow()) : 0;
  };
  const running = (id: string): FighterBattle | null => {
    const b = o.current()?.battle;
    return b && b.id === id && b.status === "running" ? b : null;
  };
  /** The round as long as it can still take a choice. */
  const openRound = (id: string, no: number) => {
    const round = running(id)?.round;
    return round && round.no === no && serverNow() < Date.parse(round.deadlineAt) ? round : null;
  };
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  function limited(
    send: (signal: AbortSignal) => Promise<BattleResult<BattleAnswer>>,
  ): Promise<BattleResult<BattleAnswer>> {
    const controller = new AbortController();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        controller.abort();
        resolve({ ok: false, code: "unavailable", status: null });
      }, PLAY_TIMEOUT_MS);
      void send(controller.signal).then((r) => {
        clearTimeout(timer);
        resolve(r);
      });
    });
  }

  /** An answer about another match than the followed one is of no use. */
  function take(r: BattleResult<BattleAnswer>) {
    if (r.ok && r.value.value.battle.id === o.current()?.battle.id) o.onBattle(r.value);
  }

  async function send(id: string, no: number, move: PetMove): Promise<void> {
    const gen = generation;
    const mine = ++choice;
    const stale = () => gen !== generation || mine !== choice;
    let early = false;
    for (;;) {
      const r = await limited((signal) => o.api.move(id, no, move, signal));
      if (gen !== generation) return;
      take(r);
      if (stale()) return;
      if (r.ok) return o.onStale();
      if (submitOutcome(r) === "unknown" || r.code === BUSY) {
        if (openRound(id, no)) {
          await sleep(RESEND_MS);
          if (stale()) return;
          if (openRound(id, no)) continue;
        }
        // Every try failed: kept as the reason, unless a read shows the server has the move after all.
        set({ pick: null, note: { matchId: id, round: no, kind: "unsent" } });
        return o.onStale();
      }
      if (r.code === "already_picked" || r.code === "round_closed") {
        const fresh = await limited((signal) => o.api.one(id, signal));
        if (gen !== generation) return;
        take(fresh);
        if (stale()) return;
        const round = openRound(id, no);
        if (r.code === "round_closed" && round && running(id)?.yourMove === null && !early) {
          early = true;
          await sleep(Math.max(0, Date.parse(round.opensAt) - serverNow()) + EARLY_MARGIN_MS);
          if (stale()) return;
          if (openRound(id, no)) continue;
        }
        // The server's `yourMove` wins over what was tapped.
        set({
          pick: null,
          note: r.code === "round_closed" ? { matchId: id, round: no, kind: "late" } : null,
        });
      } else {
        set({ pick: null, note: { matchId: id, round: no, kind: "failed" } });
      }
      return o.onStale();
    }
  }

  async function sendGiveUp(id: string): Promise<void> {
    const gen = generation;
    for (let tries = 1; ; tries++) {
      const r = await limited((signal) => o.api.giveUp(id, signal));
      if (gen !== generation) return;
      take(r);
      if (r.ok) break;
      if (submitOutcome(r) === "refused" && r.code !== BUSY) {
        const fresh = await limited((signal) => o.api.one(id, signal));
        if (gen !== generation) return;
        take(fresh);
        break;
      }
      if (!running(id)) break;
      if (tries >= GIVE_UP_TRIES) {
        set({ giveUp: { matchId: id, step: "failed" } });
        return o.onStale();
      }
      await sleep(RESEND_MS);
      if (gen !== generation) return;
    }
    set({ giveUp: null });
    o.onStale();
  }

  return {
    /** Ignored unless the round is open on the server clock and has no choice yet. */
    choose(move: PetMove): void {
      const b = o.current()?.battle;
      if (!b?.round || b.status !== "running" || b.yourMove !== null) return;
      const { no, opensAt } = b.round;
      if (!openRound(b.id, no) || serverNow() < Date.parse(opensAt)) return;
      if (state.pick?.matchId === b.id && state.pick.round === no) return;
      set({ pick: { matchId: b.id, round: no, move }, note: null });
      void send(b.id, no, move);
    },
    askGiveUp(): void {
      const b = o.current()?.battle;
      if (b?.status === "running" && state.giveUp?.step !== "sending") {
        set({ giveUp: { matchId: b.id, step: "asking" } });
      }
    },
    /** The question goes; a confirmed give-up stays on its way. */
    keepFighting(): void {
      if (state.giveUp && state.giveUp.step !== "sending") set({ giveUp: null });
    },
    confirmGiveUp(): void {
      const g = state.giveUp;
      if (!g || g.step === "sending" || !running(g.matchId)) return;
      set({ giveUp: { matchId: g.matchId, step: "sending" } });
      void sendGiveUp(g.matchId);
    },
    /** The page is left: nothing more is sent. */
    stop(): void {
      generation += 1;
      set(IDLE_PLAY);
    },
  };
}

export type PlayFlow = ReturnType<typeof createPlayFlow>;
