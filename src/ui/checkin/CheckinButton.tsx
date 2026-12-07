import type { ButtonAction } from "@/lib/checkin-popup";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { movementCopy } from "../copy/movement";
import { checkinPopupCopy } from "../copy/checkin-popup";

export type CheckinButtonProps = {
  action: ButtonAction;
  busy: boolean;
  errorCode: string | null;
  onPress: () => void;
  /** "Back to my seat" beside Check out while away from the own seat (PRE-09). */
  onBackToSeat?: () => void;
};

/** The floating Check in / Check out / Try again button (PRE-01). Pure; renders nothing when hidden. */
export function CheckinButton({
  action,
  busy,
  errorCode,
  onPress,
  onBackToSeat,
}: CheckinButtonProps) {
  if (action.kind === "hidden") return null;
  const label =
    action.kind === "checkout"
      ? checkinPopupCopy.button.checkOut
      : action.kind === "retry"
        ? checkinPopupCopy.button.retry
        : checkinPopupCopy.button.checkIn;
  return (
    <span className="pointer-events-auto flex flex-col items-end gap-2 lg:items-stretch">
      {errorCode !== null && (
        <span role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(errorCode)}
        </span>
      )}
      {action.kind === "checkout" && onBackToSeat && (
        <Button
          type="button"
          variant="pixel"
          aria-label={movementCopy.backToSeatLabel}
          onClick={onBackToSeat}
        >
          {movementCopy.backToSeat}
        </Button>
      )}
      <Button variant="pixel" onClick={onPress} disabled={busy} aria-busy={busy}>
        {label}
      </Button>
    </span>
  );
}
