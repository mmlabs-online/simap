import { roomDetailHref } from "@/lib/nav";
import type { RequestCreateResult, RequestDto } from "@/lib/requests/types";
import type { SeatDto } from "@/lib/seats/types";
import type { Tier } from "@/lib/tier";
import type { RequestsResult } from "../requests/requests-api";
import { cancelOutcome } from "../requests/requests-state";
import { actionOutcome, requestResult } from "../seats/seat-actions";

/** What is known about the caller's pending request for the open seat. */
export type PendingLookup =
  | { status: "loading" }
  | { status: "ready"; requestId: string | null }
  | { status: "error" };

/** The id of the caller's pending request for the seat, from their own request list. */
export function pendingRequestFor(items: readonly RequestDto[], seatId: string): string | null {
  return items.find((r) => r.status === "pending" && r.seat.id === seatId)?.id ?? null;
}

export type CheckinSeatButtons = {
  request: boolean;
  /** The pending request id to cancel, or null. */
  cancel: string | null;
  manage: boolean;
};

/**
 * Check-in panel actions (SEA-05, REG-01, D108). Request and Cancel for every tier; "Manage seat" for
 * Manager and Admin. Nothing else (assign, tags, cannot-seat stay on the room detail).
 */
export function checkinSeatButtons(
  tier: Tier | null | undefined,
  seat: SeatDto,
  pending: PendingLookup,
  roomDisabled: boolean,
): CheckinSeatButtons {
  if (tier == null) return { request: false, cancel: null, manage: false };
  const pendingId = pending.status === "ready" ? pending.requestId : null;
  return {
    request:
      !roomDisabled &&
      seat.occupant === null &&
      !seat.cannotSeat &&
      pending.status !== "loading" &&
      pendingId === null,
    cancel: pendingId,
    manage: tier === "manager" || tier === "admin",
  };
}

/** `/rooms/<room>?seat=<seat>`, or null for a room code a browser would collapse. */
export function manageSeatHref(roomCode: string, seatCode: string): string | null {
  const base = roomDetailHref(roomCode);
  return base === null ? null : `${base}?seat=${encodeURIComponent(seatCode)}`;
}

/**
 * `pending`: an id or null = known; "reread" = ask the server again; "keep" = unchanged.
 * `refresh`: reload the seat and the map.
 */
export type Settled = {
  pending: string | null | "reread" | "keep";
  notice: string | null;
  info: string | null;
  refresh: boolean;
  closePanel: boolean;
};

/** The outcome of "Request this seat" (201 new, 200 duplicate, or a refusal), from the result only. */
export function settleRequest(r: RequestsResult<RequestCreateResult>): Settled {
  const o = actionOutcome("request", requestResult(r));
  if (r.ok) {
    const { request } = r.value;
    return {
      pending: request.status === "pending" ? request.id : "reread",
      notice: null,
      info: o.info ?? null,
      refresh: true,
      closePanel: false,
    };
  }
  return {
    pending: o.reload ? "reread" : "keep",
    notice: o.message,
    info: null,
    refresh: o.reload,
    closePanel: o.closePanel,
  };
}

/** The outcome of "Cancel request". A request decided first is a server no-op that returns its status. */
export function settleCancel(r: RequestsResult<RequestDto>): Settled {
  const o = cancelOutcome(r);
  const isError = o.notice.tone === "error";
  return {
    pending: r.ok ? null : o.reload ? "reread" : "keep",
    notice: isError ? o.notice.text : null,
    info: isError ? null : o.notice.text,
    refresh: o.reload,
    closePanel: false,
  };
}
