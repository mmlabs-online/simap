import type { ButtonAction } from "@/lib/checkin-popup";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { checkinPopupCopy } from "../copy/checkin-popup";

export type CheckinButtonProps = {
  action: ButtonAction;
  busy: boolean;
  errorCode: string | null;
  onPress: () => void;
};

/** The floating Check in / Move here / Check out / Try again button (PRE-01, PRE-16). Pure; renders nothing when hidden. */
export function CheckinButton({ action, busy, errorCode, onPress }: CheckinButtonProps) {
  if (action.kind === "hidden") return null;
  const label =
    action.kind === "checkout"
      ? checkinPopupCopy.button.checkOut
      : action.kind === "retry"
        ? checkinPopupCopy.button.retry
        : action.kind === "move"
          ? checkinPopupCopy.button.moveHere
          : checkinPopupCopy.button.checkIn;
  return (
    <span className="pointer-events-auto flex flex-col items-end gap-2 lg:items-stretch">
      {errorCode !== null && (
        <span role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(errorCode)}
        </span>
      )}
      <Button
        variant="pixel"
        onClick={onPress}
        disabled={busy}
        aria-busy={busy}
        aria-label={
          action.kind === "move" ? checkinPopupCopy.button.moveHereLabel(action.name) : undefined
        }
      >
        {label}
      </Button>
    </span>
  );
}
