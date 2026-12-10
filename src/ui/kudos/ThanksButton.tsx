import { Button, IconButton } from "../Button";
import { Icon } from "../Icon";
import { kudosCopy } from "../copy/kudos";

/** What a surface needs to offer Thanks: the hide rule and the opener (PTS-07). */
export type ThanksControl = {
  can: (id: string, active?: boolean) => boolean;
  open: (recipient: { id: string; displayName: string }) => void;
};

/** `text`: tonal button with a label; `icon`: 44 px icon button; `inline`: small icon with a 44 px touch target. */
export function ThanksButton({
  variant,
  name,
  onClick,
}: {
  variant: "text" | "icon" | "inline";
  name: string;
  onClick: () => void;
}) {
  const label = kudosCopy.buttonLabel(name);
  if (variant === "text") {
    return (
      <Button
        variant="tonal"
        size="sm"
        icon="volunteer_activism"
        aria-label={label}
        onClick={onClick}
      >
        {kudosCopy.button}
      </Button>
    );
  }
  if (variant === "icon") {
    return <IconButton icon="volunteer_activism" label={label} onClick={onClick} />;
  }
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="relative inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-(--duration-ui) hover:text-text-primary before:absolute before:-inset-x-1 before:top-1/2 before:h-control before:-translate-y-1/2"
    >
      <Icon name="volunteer_activism" size={16} />
    </button>
  );
}
