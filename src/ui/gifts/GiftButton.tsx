import { Button, IconButton } from "../Button";
import { Icon } from "../Icon";
import { pointsCopy } from "../copy/points";
import type { ThanksControl } from "../kudos/ThanksButton";

/** Same shape as the Thanks control: the hide rule and the opener (PTS-07, PTS-16). */
export type GiftControl = ThanksControl;

/** `text`: tonal button with a label; `icon`: 44 px icon button; `inline`: small icon with a 44 px touch target. */
export function GiftButton({
  variant,
  name,
  onClick,
}: {
  variant: "text" | "icon" | "inline";
  name: string;
  onClick: () => void;
}) {
  const copy = pointsCopy.gift;
  const label = copy.buttonLabel(name);
  if (variant === "text") {
    return (
      <Button variant="tonal" size="sm" icon="redeem" aria-label={label} onClick={onClick}>
        {copy.button}
      </Button>
    );
  }
  if (variant === "icon") {
    return <IconButton icon="redeem" label={label} onClick={onClick} />;
  }
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="relative ml-1 inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-(--duration-ui) hover:text-text-primary before:absolute before:-inset-x-1 before:top-1/2 before:h-control before:-translate-y-1/2"
    >
      <Icon name="redeem" size={16} />
    </button>
  );
}
