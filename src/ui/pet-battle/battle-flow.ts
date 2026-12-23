import type { BattleAnswer, FighterBattle, MyBattleState } from "@/lib/pet-battle/view";
import { nextRequestId, submitOutcome } from "../points/request-id";
import type { BattleApi, BattleFailure, Timed } from "./battle-api";

export type FlowState = {
  busy: "open" | "accept" | null;
  /** The last refusal or failure of opening or accepting. */
  failure: BattleFailure | null;
  /** Challenges this page is cancelling or has cancelled: they are no longer the member's live battle. */
  cancelling: readonly string[];
};

export const IDLE_FLOW: FlowState = { busy: null, failure: null, cancelling: [] };

/**
 * Opening, accepting and cancelling a challenge (GAM-09). It lives with the page, not the sheet: closing the sheet
 * cancels even when the answer to opening it has not arrived or was lost. A lost open is never sent again by itself;
 * the own battle is read instead.
 */
export function createBattleFlow(o: {
  api: Pick<BattleApi, "open" | "accept" | "cancel" | "mine">;
  newId: () => string;
  /** The member's own match as last read. */
  current: () => FighterBattle | null;
  onBattle: (answer: Timed<BattleAnswer>) => void;
  onMine: (mine: Timed<MyBattleState>) => void;
  /** Show this match: opened, accepted, or accepted by someone while it was being cancelled. */
  onShow: (matchId: string) => void;
  /** Something changed on the server: read again. */
  onStale: () => void;
  onChange: (state: FlowState) => void;
}) {
  let state = IDLE_FLOW;
  const set = (patch: Partial<FlowState>) => {
    state = { ...state, ...patch };
    o.onChange(state);
  };
  let openId = o.newId();
  let acceptId = { matchId: "", requestId: "" };
  /** The sheet closed while the open request was in flight. */
  let closeRequested = false;
  /** The answer to opening was lost, so a challenge may be waiting. */
  let lost = false;

  async function readMine(): Promise<FighterBattle | null> {
    const r = await o.api.mine();
    if (!r.ok) return null;
    o.onMine(r.value);
    return r.value.value.battle;
  }

  const drop = (id: string) => set({ cancelling: state.cancelling.filter((x) => x !== id) });

  async function cancel(id: string): Promise<void> {
    if (state.cancelling.includes(id)) return;
    set({ cancelling: [...state.cancelling, id] });
    let r = await o.api.cancel(id);
    if (!r.ok && submitOutcome(r) === "unknown") r = await o.api.cancel(id);
    if (r.ok) {
      o.onBattle(r.value);
    } else {
      const b = await readMine();
      drop(id);
      // Accepted meanwhile: the match goes on.
      if (r.code === "challenge_gone" && b?.id === id) o.onShow(id);
    }
    o.onStale();
  }

  const isOwnOpen = (b: FighterBattle | null): b is FighterBattle =>
    !!b && b.status === "open" && b.you === "challenger";

  /** After a lost open: cancels the challenge if it was made. */
  async function recover() {
    lost = false;
    openId = o.newId();
    const b = await readMine();
    if (isOwnOpen(b)) await cancel(b.id);
  }

  return {
    async open(roomId: string, stake: number) {
      if (state.busy) return;
      closeRequested = false;
      lost = false;
      set({ busy: "open", failure: null });
      const r = await o.api.open({ requestId: openId, roomId, stake });
      const outcome = submitOutcome(r);
      openId = nextRequestId(openId, outcome, o.newId);
      if (r.ok) {
        o.onBattle(r.value);
        set({ busy: null });
        const b = r.value.value.battle;
        if (!closeRequested) o.onShow(b.id);
        else if (b.status === "open") await cancel(b.id);
        return;
      }
      set({ busy: null, failure: closeRequested ? null : r });
      if (outcome === "unknown") {
        lost = true;
        if (closeRequested) await recover();
        return;
      }
      if (r.code === "already_in_battle") await readMine();
      o.onStale();
    },

    async accept(matchId: string) {
      if (state.busy) return;
      if (acceptId.matchId !== matchId) acceptId = { matchId, requestId: o.newId() };
      set({ busy: "accept", failure: null });
      const r = await o.api.accept(matchId, acceptId.requestId);
      acceptId.requestId = nextRequestId(acceptId.requestId, submitOutcome(r), o.newId);
      if (r.ok) {
        o.onBattle(r.value);
        set({ busy: null });
        o.onShow(matchId);
        return;
      }
      set({ busy: null, failure: r });
      if (r.code === "already_in_battle") await readMine();
      o.onStale();
    },

    cancel,

    /** The open or accept sheet closed. */
    sheetClosed() {
      if (state.busy === "open") closeRequested = true;
      else if (lost) void recover();
    },

    /** Another sheet opens: the old message goes. */
    reset() {
      if (state.failure) set({ failure: null });
    },

    /** The page is left: an own waiting challenge is cancelled, a running match never. */
    dispose() {
      if (state.busy === "open") closeRequested = true;
      const b = o.current();
      if (isOwnOpen(b)) void cancel(b.id);
    },

    /** The tab is closing: one best-effort cancel. */
    pagehide() {
      const b = o.current();
      if (isOwnOpen(b)) void o.api.cancel(b.id, { keepalive: true });
    },
  };
}

export type BattleFlow = ReturnType<typeof createBattleFlow>;
