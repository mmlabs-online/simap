import Link from "next/link";
import type { SeatDto } from "@/lib/seats/types";
import type { Tier } from "@/lib/tier";
import { Button } from "../Button";
import { checkinCopy } from "../copy/checkin";
import { movementCopy } from "../copy/movement";
import { checkinSeatButtons, manageSeatHref, type PendingLookup } from "./checkin-seat-actions";

/**
 * Check-in panel actions (SEA-05, D108): Request or Cancel in place, and "Manage seat" for Manager and Admin.
 * `seat` is the detail seat once it is ready, else `null` (no buttons). The notice shows in every view.
 */
export function CheckinSeatActions({
  tier,
  seat,
  roomDisabled = false,
  pending,
  notice,
  info,
  busy,
  onRequest,
  onCancel,
  sitHere,
}: {
  tier: Tier | null | undefined;
  seat: SeatDto | null;
  roomDisabled?: boolean;
  pending: PendingLookup;
  notice: string | null;
  info: string | null;
  busy: boolean;
  onRequest: (seat: SeatDto) => void;
  onCancel: (requestId: string) => void;
  /** "Sit here" in the own seat's detail while away from it (PRE-09); given only then. */
  sitHere?: { onPress: () => void; seatCode: string };
}) {
  const buttons = seat ? checkinSeatButtons(tier, seat, pending, roomDisabled) : null;
  const copy = checkinCopy.seatActions;
  const href = seat && buttons?.manage ? manageSeatHref(seat.roomCode, seat.code) : null;
  const primary = seat && buttons ? (buttons.cancel ?? (buttons.request ? "request" : null)) : null;
  return (
    <>
      {notice && (
        <p role="alert" className="text-label font-semibold text-danger">
          {notice}
        </p>
      )}
      {info && (
        <p role="status" className="text-label font-semibold text-text-primary">
          {info}
        </p>
      )}
      {sitHere && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            type="button"
            variant="tonal"
            className="w-full sm:w-auto"
            aria-label={movementCopy.sitHereLabel(sitHere.seatCode)}
            onClick={sitHere.onPress}
          >
            {movementCopy.sitHere}
          </Button>
        </div>
      )}
      {seat && buttons && (primary !== null || href !== null) && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {primary !== null && (
            <Button
              variant="tonal"
              className="w-full sm:w-auto"
              aria-disabled={busy ? "true" : undefined}
              aria-label={
                buttons.cancel !== null ? copy.cancelLabel(seat.code) : copy.requestLabel(seat.code)
              }
              onClick={() => {
                if (busy) return;
                if (buttons.cancel !== null) onCancel(buttons.cancel);
                else onRequest(seat);
              }}
            >
              {buttons.cancel !== null ? copy.cancel : copy.request}
            </Button>
          )}
          {href !== null && (
            <Link
              href={href}
              aria-label={copy.manageLabel(seat.code)}
              className="inline-flex min-h-control w-full items-center justify-center text-label font-semibold text-text-primary underline sm:w-auto"
            >
              {copy.manage}
            </Link>
          )}
        </div>
      )}
    </>
  );
}
