import type { ReactNode } from "react";
import { Button } from "../Button";
import { portalCopy } from "../copy/portal";
import { CookieIcon } from "../CookieIcon";
import { Icon } from "../Icon";
import type { Offer } from "./pixel-look-state";

const copy = portalCopy.profile.character;
const shop = copy.shop;

const FOCUS =
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus";
const SELECTED = "has-[:checked]:border-2 has-[:checked]:border-workspace-primary";
const CARD =
  "relative flex min-h-control min-w-control cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-border bg-surface p-2 has-[:disabled]:cursor-not-allowed";
const PILL =
  "inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface px-2 text-caption text-text-primary";

export type LookOptionCardProps = {
  /** The choice; null is the empty "None" / "No pet" card. */
  offer: Offer | null;
  checked: boolean;
  radioName: string;
  /** The radios are off (saving, or the lists are loading). */
  disabled: boolean;
  /** The decorative figure of the choice (nothing without art). */
  figure: ReactNode;
  /** Text of the empty card. */
  emptyLabel: string;
  onSelect: () => void;
  onUnlock: (id: string) => void;
};

function Price({ n, lock }: { n: number; lock: boolean }) {
  return (
    <span className={PILL}>
      {lock && <Icon name="lock" size={14} />}
      <CookieIcon size={1} className="shrink-0" />
      {shop.priceTag(n)}
    </span>
  );
}

const check = () => (
  <Icon
    name="check"
    size={16}
    className="pointer-events-none absolute right-1 top-1 text-workspace-primary"
  />
);

/**
 * One card of a choice group. Free and owned choices are radio labels. A locked priced choice is a button: its
 * price and lock sit inside the card and pressing it opens the unlock dialog (it cannot be selected). A priced
 * choice worn before it was priced stays selectable and keeps a compact Unlock button in its card. Hook-free.
 */
export function LookOptionCard({
  offer: o,
  checked,
  radioName,
  disabled,
  figure,
  emptyLabel,
  onSelect,
  onUnlock,
}: LookOptionCardProps) {
  if (o?.lock && o.price !== undefined) {
    return (
      <button
        type="button"
        aria-label={shop.lockedName(o.name, o.price)}
        disabled={disabled}
        onClick={() => onUnlock(o.id)}
        className={`${CARD} min-w-24 border-dashed enabled:hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}
      >
        <span className="flex flex-col items-center gap-1 opacity-50">{figure}</span>
        <span className="text-label font-normal text-text-primary">{o.name}</span>
        {o.slot === "outfit" && (
          <span className="text-caption text-text-secondary">{copy.outfitTag}</span>
        )}
        <Price n={o.price} lock />
      </button>
    );
  }
  const name = o ? (o.owned ? shop.ownedName(o.name) : o.name) : emptyLabel;
  const label = (cls: string) => (
    <label key={o?.id ?? "none"} className={cls}>
      <input
        type="radio"
        className="sr-only"
        name={radioName}
        value={o?.id ?? ""}
        checked={checked}
        disabled={disabled}
        aria-label={name}
        onChange={onSelect}
      />
      {figure}
      <span className="text-label font-normal text-text-primary">{o ? o.name : emptyLabel}</span>
      {o?.slot === "outfit" && (
        <span className="text-caption text-text-secondary">{copy.outfitTag}</span>
      )}
      {o?.mark && <span className="text-caption text-text-secondary">{copy.notOffered}</span>}
      {o && o.price !== undefined && <Price n={o.price} lock={false} />}
      {checked && check()}
    </label>
  );
  if (!o || o.price === undefined) return label(`${CARD} ${SELECTED} ${FOCUS}`);
  return (
    <div
      className={`relative flex w-full flex-col gap-1 rounded-md border border-border bg-surface p-1 ${SELECTED}`}
    >
      {label(`${CARD} border-0 p-1 ${FOCUS}`)}
      <p className="px-1 text-caption text-text-secondary">{shop.keepHint}</p>
      <Button
        type="button"
        variant="tonal"
        size="sm"
        aria-label={shop.unlockLabel(o.name, o.price)}
        disabled={disabled}
        onClick={() => onUnlock(o.id)}
      >
        {shop.unlock}
      </Button>
    </div>
  );
}
