import { PRESENCE_STATUSES, type PresenceStatus } from "@/lib/presence/status";
import { presenceCopy } from "../copy/presence";
import { StatusIcon } from "../presence/StatusIcon";

const BTN =
  "flex min-h-control items-center justify-center gap-2 rounded-lg border px-3 text-label font-semibold enabled:cursor-pointer disabled:cursor-wait disabled:opacity-50";

/** PRE-10: pick one of the four statuses or clear it. Pure: state and handlers come from props. */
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
  return (
    <fieldset className="mt-2 flex min-w-0 flex-col gap-2">
      <legend className="text-label font-semibold text-text-primary">
        {presenceCopy.status.legend}
      </legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PRESENCE_STATUSES.map((key) => (
          <button
            key={key}
            type="button"
            disabled={busy}
            aria-pressed={current === key}
            onClick={() => onPick(key)}
            className={`${BTN} ${current === key ? "border-text-primary bg-text-primary text-surface" : "border-border bg-surface text-text-primary"}`}
          >
            <StatusIcon status={key} className="size-4 shrink-0" />
            {presenceCopy.status.label[key]}
          </button>
        ))}
      </div>
      {current ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onPick(null)}
          className={`${BTN} self-start border-border bg-surface text-text-primary`}
        >
          {presenceCopy.status.clear}
        </button>
      ) : (
        <p className="text-caption text-text-secondary">{presenceCopy.status.hint}</p>
      )}
      {errorCode ? (
        <p role="alert" className="text-label font-semibold text-danger">
          {presenceCopy.statusError(errorCode)}
        </p>
      ) : null}
    </fieldset>
  );
}
