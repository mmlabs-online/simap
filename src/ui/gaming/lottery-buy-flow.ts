import type { BuyTicketsResponse, NextDrawDto } from "@/lib/lottery/types";
import { lotteryCopy } from "../copy/lottery";
import { nextRequestId, submitOutcome } from "../points/request-id";
import type { LotteryResult } from "./lottery-api";

export type BuyMessage = { kind: "success" | "notice" | "error"; text: string };

/** What the Buy area does after one answer. */
export type BuyEffects = {
  message: BuyMessage;
  /** Read the lottery state again (the server is the truth). */
  refetch: boolean;
  /** Read the own balance again. */
  readBalance: boolean;
  /** The balance from the response, when it carried one. */
  balance: number | null;
  clearDraft: boolean;
  /** The numbers bought (from the response), on success only. */
  bought: string[] | null;
  requestId: string;
  /** `draw_closed`: the draw to buy into from now on (the next state read replaces it). */
  target: NextDrawDto | null;
};

const REFETCH_CODES: readonly string[] = [
  "too_far",
  "not_checked_in",
  "not_checked_in_here",
  "no_kiosk",
  "lottery_off",
  "points_off",
  "number_taken",
  "price_changed",
  "ticket_cap",
  "not_allowed",
];

/**
 * Maps one buy answer to effects (GAM-03). The request id stays the same only after an unknown outcome (D168), so a
 * retry replays the first write; after any definite answer a new id is made. A refusal keeps the draft.
 */
export function settleBuy(
  r: LotteryResult<BuyTicketsResponse>,
  ctx: { requestId: string; gen: () => string },
): BuyEffects {
  const outcome = submitOutcome(r);
  const requestId = nextRequestId(ctx.requestId, outcome, ctx.gen);
  const base = {
    refetch: false,
    readBalance: false,
    balance: null,
    clearDraft: false,
    bought: null,
    requestId,
    target: null,
  };
  if (r.ok) {
    const bought = r.value.tickets.map((t) => t.number);
    return {
      ...base,
      refetch: true,
      balance: r.value.balance,
      clearDraft: true,
      bought,
      message: { kind: "success", text: lotteryCopy.buy.success(bought, r.value.charged) },
    };
  }
  if (outcome === "unknown") {
    return { ...base, message: { kind: "error", text: lotteryCopy.buy.unknown } };
  }
  if (r.code === "draw_closed" && r.next) {
    return {
      ...base,
      refetch: true,
      target: r.next,
      message: { kind: "notice", text: lotteryCopy.buy.movedToNext(r.next.drawNo) },
    };
  }
  const text =
    r.code === "ticket_cap" && r.remaining !== undefined
      ? lotteryCopy.buy.capRemaining(r.remaining, r.cap)
      : lotteryCopy.buy.errorFor(r.code);
  return {
    ...base,
    refetch: r.code === "draw_closed" || REFETCH_CODES.includes(r.code),
    readBalance: r.code === "not_enough_points",
    message: { kind: "error", text },
  };
}
