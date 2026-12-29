import type { OpenRoundInput, PlaceBetInput } from "@/lib/validate/xidach";
import { isBusyAnswer, isLiveRound } from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { BattleFailure, Timed } from "../pet-battle/battle-api";
import { nextRequestId, submitOutcome } from "../points/request-id";
import type { XidachApi } from "./table-api";

/** A request whose answer was lost: the fields are locked and it is sent again as it is. */
export type LockedRequest =
  | { kind: "open"; body: OpenRoundInput }
  | { kind: "bet"; roundId: string; body: PlaceBetInput };

export type FlowState = {
  busy: "open" | "bet" | "deal" | "cancel" | null;
  /** The last refusal or failure shown in the sheet. */
  failure: BattleFailure | null;
  locked: LockedRequest | null;
};

export const IDLE_FLOW: FlowState = { busy: null, failure: null, locked: null };

/** No bet yet, so the banker may still withdraw it. */
export const isEmptyOwnRound = (r: RoundView | null): r is RoundView =>
  !!r && r.you === "banker" && r.status === "betting" && r.players.length === 0;

/**
 * Opening, betting, dealing and cancelling (GAM-15). It lives with the page, not the sheet: closing the sheet of an
 * empty round cancels it even when the answer to opening it has not arrived or was lost. A request is never sent again
 * by itself, except one repeat of a lost cancel.
 */
export function createRoundFlow(o: {
  api: Pick<XidachApi, "open" | "bet" | "deal" | "cancel" | "mine">;
  newId: () => string;
  /** The member's own round as last read or answered. */
  current: () => RoundView | null;
  onRound: (answer: Timed<XidachAnswer>) => void;
  onMine: (mine: Timed<MyXidachState>) => void;
  /** Show this round: opened, joined, or found after a lost answer. Never once the sheet was closed. */
  onShow: (roundId: string) => void;
  /** The waiting sheet is done with: its round was cancelled, or two tries to cancel it were lost. */
  onClose: (roundId: string) => void;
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
  let betId = { roundId: "", requestId: "" };
  /** The sheet closed while the open or bet request was in flight. */
  let closeRequested = false;
  /** The page was left: no new read, the token may be another organization's by now. */
  let disposed = false;
  const withdrawn = new Set<string>();

  /** Not busy any more, unless a cancel took over while the request was in flight. */
  const free = (kind: "open" | "bet") => (state.busy === kind ? null : state.busy);

  async function readMine(): Promise<RoundView | null> {
    if (disposed) return null;
    const r = await o.api.mine();
    if (!r.ok) return null;
    o.onMine(r.value);
    return r.value.value.round;
  }

  /** Cancels a round nobody sees any more: one repeat when the answer is lost. */
  async function withdraw(roundId: string): Promise<void> {
    if (withdrawn.has(roundId)) return;
    withdrawn.add(roundId);
    let r = await o.api.cancel(roundId);
    if (!r.ok && submitOutcome(r) === "unknown" && !disposed) r = await o.api.cancel(roundId);
    if (r.ok) o.onRound(r.value);
    else {
      withdrawn.delete(roundId);
      await readMine();
    }
    o.onStale();
  }

  /** After a lost open with the sheet closed: cancels the round if it was made and has no bet. */
  async function recover() {
    const round = await readMine();
    if (!disposed && isEmptyOwnRound(round)) await withdraw(round.id);
  }

  /** Opened and closed meanwhile: a later read may already show a bet, so the round goes on. */
  async function opened(round: RoundView) {
    const known = o.current();
    if (isEmptyOwnRound(round) && (known?.id !== round.id || isEmptyOwnRound(known))) {
      await withdraw(round.id);
    }
  }

  return {
    async open(input: Omit<OpenRoundInput, "requestId">) {
      if (state.busy) return;
      closeRequested = false;
      const held = state.locked?.kind === "open" ? state.locked : null;
      const body = held?.body ?? { ...input, requestId: openId };
      set({ busy: "open", failure: null });
      const r = await o.api.open(body);
      if (r.ok) {
        openId = o.newId();
        o.onRound(r.value);
        set({ busy: free("open"), locked: null });
        o.onStale();
        const round = r.value.value.round;
        if (!closeRequested) o.onShow(round.id);
        else await opened(round);
        return;
      }
      // Nothing was written and nothing is new: the same request, and the same lock, stay.
      const nothingWritten =
        isBusyAnswer(r) || (held !== null && r.code === "too_many_xidach_requests");
      const outcome = nothingWritten ? "unknown" : submitOutcome(r);
      openId = nextRequestId(body.requestId, outcome, o.newId);
      if (nothingWritten) {
        if (closeRequested && held) await recover();
        set({ busy: free("open"), failure: closeRequested ? null : r });
        return;
      }
      if (outcome === "unknown") {
        if (closeRequested) {
          set({ busy: free("open"), locked: null });
          openId = o.newId();
          return recover();
        }
        const round = await readMine();
        if (round?.you === "banker" && isLiveRound(round.status)) {
          openId = o.newId();
          set({ busy: free("open"), locked: null });
          if (!closeRequested) o.onShow(round.id);
          else await opened(round);
          return;
        }
        if (closeRequested) {
          set({ busy: free("open"), locked: null });
          openId = o.newId();
          return;
        }
        set({ busy: free("open"), failure: r, locked: { kind: "open", body } });
        return;
      }
      set({ busy: free("open"), locked: null, failure: closeRequested ? null : r });
      if (r.code === "already_playing") await readMine();
      o.onStale();
    },

    async bet(roundId: string, bet: number) {
      if (state.busy) return;
      if (betId.roundId !== roundId) betId = { roundId, requestId: o.newId() };
      closeRequested = false;
      const held =
        state.locked?.kind === "bet" && state.locked.roundId === roundId ? state.locked : null;
      const body = held?.body ?? { requestId: betId.requestId, bet };
      set({ busy: "bet", failure: null });
      const r = await o.api.bet(roundId, body);
      if (r.ok) {
        betId = { roundId: "", requestId: "" };
        o.onRound(r.value);
        set({ busy: free("bet"), locked: null });
        o.onStale();
        if (!closeRequested) o.onShow(roundId);
        return;
      }
      const nothingWritten =
        isBusyAnswer(r) || (held !== null && r.code === "too_many_xidach_requests");
      const outcome = nothingWritten ? "unknown" : submitOutcome(r);
      betId.requestId = nextRequestId(body.requestId, outcome, o.newId);
      if (nothingWritten) {
        set({ busy: free("bet"), failure: closeRequested ? null : r });
        // Closed, and an earlier try may have held it.
        if (closeRequested && held) await readMine();
        return;
      }
      if (outcome === "unknown") {
        // A lost bet may have been held: find the round even with the sheet closed.
        const round = await readMine();
        if (round?.id === roundId) {
          set({ busy: free("bet"), locked: null });
          if (!closeRequested) o.onShow(roundId);
          return;
        }
        set(
          closeRequested
            ? { busy: free("bet"), locked: null }
            : { busy: free("bet"), failure: r, locked: { kind: "bet", roundId, body } },
        );
        return;
      }
      set({ busy: free("bet"), locked: null, failure: closeRequested ? null : r });
      if (r.code === "already_playing") await readMine();
      o.onStale();
    },

    async deal(roundId: string) {
      if (state.busy) return;
      set({ busy: "deal", failure: null });
      const r = await o.api.deal(roundId);
      if (r.ok) {
        o.onRound(r.value);
        set({ busy: null });
        o.onStale();
        return;
      }
      if (!isBusyAnswer(r) && submitOutcome(r) === "unknown") await readMine();
      set({ busy: null, failure: r });
      o.onStale();
    },

    /** Cancel, or the close of a waiting sheet without a bet. The sheet stays until the answer. */
    async cancel(roundId: string) {
      // A read can show that sheet before the open answer: closing it closes that request's sheet too.
      if (state.busy === "open") closeRequested = true;
      else if (state.busy) return;
      set({ busy: "cancel", failure: null, locked: null });
      withdrawn.add(roundId);
      let r = await o.api.cancel(roundId);
      if (!r.ok && submitOutcome(r) === "unknown" && !disposed) r = await o.api.cancel(roundId);
      if (r.ok) {
        // Closed first, so the sheet never shows the cancelled round.
        o.onClose(roundId);
        o.onRound(r.value);
        set({ busy: null });
      } else {
        withdrawn.delete(roundId);
        await readMine();
        if (submitOutcome(r) === "unknown") {
          o.onClose(roundId);
          set({ busy: null });
        } else set({ busy: null, failure: r });
      }
      o.onStale();
    },

    /** A sheet closed without cancelling. Nothing is withdrawn here but a round whose open answer was lost. */
    sheetClosed() {
      if (state.busy === "open" || state.busy === "bet") closeRequested = true;
      const lost = state.busy ? null : state.locked;
      if (!lost) return;
      openId = o.newId();
      set({ locked: null, failure: null });
      if (lost.kind === "open") void recover();
      else void readMine();
    },

    /** Another view takes the sheet: the old message and the locked request go. */
    reset() {
      if (state.busy) return;
      if (state.locked) openId = o.newId();
      if (state.failure || state.locked) set({ failure: null, locked: null });
    },

    /** The page is (again) mounted. */
    attach() {
      disposed = false;
    },

    /** The page is left inside the app: one cancel for an own round without a bet. */
    dispose() {
      disposed = true;
      if (state.busy === "open") closeRequested = true;
      const round = o.current();
      if (isEmptyOwnRound(round) && !withdrawn.has(round.id)) void o.api.cancel(round.id);
    },

    busy: () => state.busy,
  };
}

export type RoundFlow = ReturnType<typeof createRoundFlow>;
