import type { OpenRoundInput, PlaceBetInput } from "@/lib/validate/xidach";
import { isBusyAnswer, isLiveRound } from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { BattleFailure, Timed } from "../pet-battle/battle-api";
import { READ_TIMEOUT_MS } from "../pet-battle/battle-sync";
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
  /** The open or bet `busy` and `failure` are about; null when they are about a deal or a cancel. */
  request: LockedRequest | null;
};

/** After a lost answer `/me` is read again after these delays, the last one repeating, until a read succeeds. */
export const FIND_RETRY_MS = [1000, 2000, 4000, 8000, 10_000] as const;

export const IDLE_FLOW: FlowState = { busy: null, failure: null, locked: null, request: null };

/**
 * The flow as one sheet may show it: a request, its lock and its failure belong to their own room (open) or round
 * (bet) only. `pending` is what was sent and is still unanswered or locked; `blocked` = another sheet's request is in
 * flight, so this one cannot send yet.
 */
export function flowFor(state: FlowState, here: { roomId: string | null; roundId: string | null }) {
  const isHere = (r: LockedRequest) =>
    r.kind === "open" ? r.body.roomId === here.roomId : r.roundId === here.roundId;
  const ours = !state.request || isHere(state.request);
  const sending = state.busy === "open" || state.busy === "bet";
  const locked = state.locked && isHere(state.locked) ? state.locked : null;
  return {
    busy: ours ? state.busy : null,
    blocked: !ours && sending,
    failure: ours ? state.failure : null,
    locked,
    pending: locked ?? (ours && sending ? state.request : null),
  };
}

/** Refusals that another read cannot change: the repeat after a lost answer stops at them. */
const isFinalRefusal = (f: BattleFailure): boolean =>
  f.status === 401 ||
  f.status === 403 ||
  ["unauthenticated", "forbidden", "member_deactivated", "org_required"].includes(f.code);

/** No bet yet, so the banker may still withdraw it. */
export const isEmptyOwnRound = (r: RoundView | null): r is RoundView =>
  !!r && r.you === "banker" && r.status === "betting" && r.players.length === 0;

/**
 * Opening, betting, dealing and cancelling (GAM-15). It lives with the page, not the sheet: closing the sheet of an
 * empty round cancels it even when the answer to opening it has not arrived or was lost. A write is never sent again
 * by itself, except one repeat of a lost cancel; after a lost answer only the own read is repeated.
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
  /**
   * The server holds the open or bet this tab sent: once per round, also for a re-send or a recovered answer, with
   * the sheet closed too. Never for a round that is cancelled or about to be.
   */
  onAccepted?: (round: RoundView) => void;
  /** Something changed on the server: read again. */
  onStale: () => void;
  onChange: (state: FlowState) => void;
  /** The tab is shown: a hidden one does not repeat its reads. */
  isVisible?: () => boolean;
}) {
  let state = IDLE_FLOW;
  const set = (patch: Partial<FlowState>) => {
    state = { ...state, ...patch };
    o.onChange(state);
  };
  let openId = o.newId();
  /** The room `openId` was sent for: another room's open is another request. */
  let openRoom: string | null = null;
  /** Raised when an open in flight is cancelled: its late answer is then not the current request any more. */
  let attempt = 0;
  /** The repeat of the read after a lost answer; null while none waits. */
  let findTimer: ReturnType<typeof setTimeout> | null = null;
  let findTries = 0;
  /** A repeat that was due while the tab was hidden. */
  let findPaused = false;
  /** The latest read was refused for good. */
  let refused = false;
  /** A lost open whose sheet was closed: an empty round that turns up is cancelled. */
  let abandoned = false;
  let betId = { roundId: "", requestId: "" };
  /** The sheet closed while the open or bet request was in flight. */
  let closeRequested = false;
  /** The page was left: no new read, the token may be another organization's by now. */
  let disposed = false;
  const withdrawn = new Set<string>();
  const accepted = new Set<string>();
  /** The open or bet whose answer is not known yet: what a round read after a lost one must match. */
  let sought: LockedRequest | null = null;

  function accept(round: RoundView) {
    sought = null;
    if (disposed || round.status === "cancelled" || accepted.has(round.id)) return;
    accepted.add(round.id);
    o.onAccepted?.(round);
  }

  const isSought = (round: RoundView) =>
    sought?.kind === "open"
      ? round.you === "banker" &&
        round.roomId === sought.body.roomId &&
        isLiveRound(round.status) &&
        !(closeRequested && isEmptyOwnRound(round))
      : sought?.roundId === round.id && round.you === "player";

  /** Not busy any more, unless a cancel took over while the request was in flight. */
  const free = (kind: "open" | "bet") => (state.busy === kind ? null : state.busy);

  /** The own round as the server has it now; undefined when it could not be read. */
  async function readMine(): Promise<RoundView | null | undefined> {
    if (disposed) return undefined;
    const r = await o.api.mine(AbortSignal.timeout(READ_TIMEOUT_MS));
    refused = !r.ok && isFinalRefusal(r);
    if (!r.ok) return undefined;
    o.onMine(r.value);
    return r.value.value.round;
  }

  function stopFinding() {
    if (findTimer !== null) clearTimeout(findTimer);
    findTimer = null;
    findTries = 0;
    findPaused = false;
  }

  /**
   * The read after a lost open or bet. Cookies may be held by a round nothing else tells of, so a failed read is
   * repeated, with the sheet closed too, until one succeeds.
   */
  async function findLost(): Promise<RoundView | null | undefined> {
    if (findTimer !== null) clearTimeout(findTimer);
    findTimer = null;
    const round = await readMine();
    if (disposed) return undefined;
    if (round === undefined) {
      // Another read of this kind may have set it meanwhile.
      if (findTimer !== null) clearTimeout(findTimer);
      findTimer = null;
      if (refused) {
        stopFinding();
        abandoned = false;
        return undefined;
      }
      const delay = FIND_RETRY_MS[Math.min(findTries, FIND_RETRY_MS.length - 1)]!;
      findTries += 1;
      findTimer = setTimeout(() => {
        findTimer = null;
        if (o.isVisible && !o.isVisible()) findPaused = true;
        else void findLost();
      }, delay);
      return undefined;
    }
    stopFinding();
    const cancelIt = abandoned;
    abandoned = false;
    if (cancelIt && isEmptyOwnRound(round)) await withdraw(round.id);
    else if (round && isSought(round)) accept(round);
    sought = null;
    return round;
  }

  /** Cancels a round nobody sees any more: one repeat when the answer is lost. */
  async function withdraw(roundId: string): Promise<void> {
    // Not after the page was left: the token may be another organization's. The bank returns when betting ends.
    if (disposed || withdrawn.has(roundId)) return;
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
    abandoned = true;
    findTries = 0;
    await findLost();
  }

  /** Opened and closed meanwhile: a later read may already show a bet, so the round goes on. */
  async function opened(round: RoundView, walks = true) {
    const known = o.current();
    if (isEmptyOwnRound(round) && (known?.id !== round.id || isEmptyOwnRound(known))) {
      await withdraw(round.id);
    } else if (walks) accept(round);
  }

  return {
    async open(input: Omit<OpenRoundInput, "requestId">) {
      if (state.busy) return;
      closeRequested = false;
      const held =
        state.locked?.kind === "open" && state.locked.body.roomId === input.roomId
          ? state.locked
          : null;
      if (openRoom !== null && openRoom !== input.roomId) openId = o.newId();
      openRoom = input.roomId;
      const body = held?.body ?? { ...input, requestId: openId };
      set({ busy: "open", failure: null, locked: held, request: { kind: "open", body } });
      sought = { kind: "open", body };
      const mine = attempt;
      const r = await o.api.open(body);
      // Cancelled while it was on its way: neither the next request's id nor its state is this answer's to change.
      if (mine !== attempt) {
        if (r.ok) o.onRound(r.value);
        o.onStale();
        return;
      }
      if (r.ok) {
        stopFinding();
        openId = o.newId();
        o.onRound(r.value);
        set({ busy: free("open"), locked: null });
        o.onStale();
        const round = r.value.value.round;
        if (!closeRequested) {
          o.onShow(round.id);
          accept(round);
        } else await opened(round);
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
        const round = await findLost();
        if (mine !== attempt) return;
        if (round?.you === "banker" && isLiveRound(round.status)) {
          openId = o.newId();
          set({ busy: free("open"), locked: null });
          // Shown as before, but a round of another room was not opened by this request: no walk (GAM-16).
          const walks = round.roomId === body.roomId;
          if (!closeRequested) {
            o.onShow(round.id);
            if (walks) accept(round);
          } else await opened(round, walks);
          return;
        }
        if (closeRequested) {
          set({ busy: free("open"), locked: null });
          openId = o.newId();
          // Closed during the read; a repeat of it is waiting when it failed.
          if (round === undefined) abandoned = true;
          return;
        }
        set({ busy: free("open"), failure: r, locked: { kind: "open", body } });
        return;
      }
      sought = null;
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
      set({ busy: "bet", failure: null, locked: held, request: { kind: "bet", roundId, body } });
      sought = { kind: "bet", roundId, body };
      const r = await o.api.bet(roundId, body);
      if (r.ok) {
        stopFinding();
        betId = { roundId: "", requestId: "" };
        o.onRound(r.value);
        set({ busy: free("bet"), locked: null });
        o.onStale();
        if (!closeRequested) o.onShow(roundId);
        accept(r.value.value.round);
        return;
      }
      const nothingWritten =
        isBusyAnswer(r) || (held !== null && r.code === "too_many_xidach_requests");
      const outcome = nothingWritten ? "unknown" : submitOutcome(r);
      betId.requestId = nextRequestId(body.requestId, outcome, o.newId);
      if (nothingWritten) {
        set({ busy: free("bet"), failure: closeRequested ? null : r });
        // Closed, and an earlier try may have held it.
        if (closeRequested && held) await findLost();
        return;
      }
      if (outcome === "unknown") {
        // A lost bet may have been held: find the round even with the sheet closed.
        const round = await findLost();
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
      sought = null;
      set({ busy: free("bet"), locked: null, failure: closeRequested ? null : r });
      if (r.code === "already_playing") await readMine();
      o.onStale();
    },

    async deal(roundId: string) {
      if (state.busy) return;
      set({ busy: "deal", failure: null, request: null });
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
      // A read can show that sheet before the open answer: that request is done with, and the next open is a new one.
      if (state.busy === "open") {
        attempt += 1;
        openId = o.newId();
      } else if (state.busy) return;
      sought = null;
      set({ busy: "cancel", failure: null, locked: null, request: null });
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
      sought = lost;
      findTries = 0;
      if (lost.kind === "open") void recover();
      else void findLost();
    },

    /** Another view takes the sheet: the old message and the locked request go. */
    reset() {
      // The member is back at the table: a round that turns up is shown, not cancelled under them.
      abandoned = false;
      // Nor by a request whose sheet was closed: its answer now has a sheet again.
      closeRequested = false;
      if (state.busy) return;
      if (state.locked) openId = o.newId();
      if (state.failure || state.locked) set({ failure: null, locked: null });
    },

    /** The tab is shown again. */
    visible() {
      if (!findPaused || disposed) return;
      findPaused = false;
      void findLost();
    },

    /** The page is (again) mounted. */
    attach() {
      disposed = false;
    },

    /** The page is left inside the app: one cancel for an own round without a bet. */
    dispose() {
      disposed = true;
      stopFinding();
      if (state.busy === "open") closeRequested = true;
      const round = o.current();
      if (isEmptyOwnRound(round) && !withdrawn.has(round.id)) void o.api.cancel(round.id);
    },

    busy: () => state.busy,
  };
}

export type RoundFlow = ReturnType<typeof createRoundFlow>;
