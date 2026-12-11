import { PRESENCE_STATUSES, type PresenceStatus } from "@/lib/presence/status";
import { presenceCopy } from "../copy/presence";
import { StatusIcon } from "../presence/StatusIcon";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";

const ICON = "size-4 shrink-0";

/** PRE-10: the status dropdown beside Capture: pick one of the four statuses or clear it. Pure: state and handlers come from props. */
export function PresenceStatusPicker({
  current,
  busy,
  errorCode,
  onPick,
}: {
  current: PresenceStatus | null;
  busy: boolean;
  errorCode: string | null;
  onPick: (status: PresenceStatus | null) => void;
}) {
  const items: ActionMenuItem[] = PRESENCE_STATUSES.map((key) => ({
    key,
    label: presenceCopy.status.label[key],
    icon: <StatusIcon status={key} className={ICON} />,
    current: current === key,
    onSelect: () => onPick(key),
  }));
  if (current) {
    items.push({ key: "clear", label: presenceCopy.status.clear, onSelect: () => onPick(null) });
  }
  return (
    <>
      <ActionMenu
        label={presenceCopy.status.menuLabel}
        disabled={busy}
        trigger={
          current ? (
            <>
              <StatusIcon status={current} className={ICON} />
              {presenceCopy.status.label[current]}
            </>
          ) : (
            presenceCopy.status.trigger
          )
        }
        items={items}
      />
      {errorCode ? (
        <p role="alert" className="w-full text-label font-semibold text-danger">
          {presenceCopy.statusError(errorCode)}
        </p>
      ) : null}
    </>
  );
}
