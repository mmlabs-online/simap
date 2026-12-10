import type { WhosHereRow } from "@/lib/presence/whos-here";
import type { Atlas } from "../roomlayout/loadAtlas";
import { Button } from "../Button";
import { ThanksButton, type ThanksControl } from "../kudos/ThanksButton";
import { presenceCopy } from "../copy/presence";
import { StatusIcon } from "../presence/StatusIcon";
import { PixelHead } from "./PixelHead";

/** The "Online" list of one room (member cards). Pure: rows, state and handlers come from props. */
export function WhosHere({
  status,
  rows,
  stale,
  atlas,
  onFocus,
  onRetry,
  thank,
}: {
  status: "loading" | "ready" | "error";
  rows: readonly WhosHereRow[];
  stale: boolean;
  atlas: Atlas | null;
  onFocus: (seatCode: string) => void;
  onRetry: () => void;
  /** Thanks (PTS-07): a sibling Thank button on other members' rows. */
  thank?: ThanksControl;
}) {
  if (status === "loading") {
    return (
      <p aria-busy="true" role="status" className="mt-2 text-label font-normal text-text-secondary">
        {presenceCopy.loading}
      </p>
    );
  }
  if (status === "error") {
    return (
      <div className="mt-2 flex flex-col items-start gap-3">
        <p role="alert" className="text-label font-semibold text-danger">
          {presenceCopy.error}
        </p>
        <Button variant="tonal" size="sm" onClick={onRetry}>
          {presenceCopy.retry}
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-2 flex flex-col gap-2">
      {stale && (
        <p role="status" className="text-label font-semibold text-text-secondary">
          {presenceCopy.stale}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-label font-normal text-text-secondary">{presenceCopy.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => {
            const name = row.unnamed ? presenceCopy.unnamed : row.name;
            return (
              <li
                key={`${row.memberId}:${row.seatCode}`}
                className={thank ? "flex items-stretch gap-2" : undefined}
              >
                <button
                  type="button"
                  disabled={!row.focusable}
                  aria-label={presenceCopy.focusLabel(
                    name,
                    row.seatCode,
                    row.status ? presenceCopy.status.label[row.status] : null,
                  )}
                  onClick={() => onFocus(row.seatCode)}
                  className={`flex min-h-control ${thank ? "min-w-0 flex-1" : "w-full"} items-center gap-3 rounded-lg border border-border bg-surface p-2 text-left enabled:cursor-pointer enabled:hover:bg-canvas disabled:cursor-not-allowed transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out`}
                >
                  <PixelHead atlas={atlas} character={row.character} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-label font-semibold text-text-primary">
                      {name}
                    </span>
                    <span className="text-caption text-text-secondary">
                      {row.seatCode} · <time dateTime={row.checkedInAt}>{row.time}</time> ·{" "}
                      {presenceCopy.source[row.source]}
                      {row.focusable ? null : ` · ${presenceCopy.notOnMap}`}
                    </span>
                    {row.status ? (
                      <span
                        data-status={row.status}
                        className="flex items-center gap-1 text-caption font-semibold text-text-primary"
                      >
                        <StatusIcon status={row.status} className="size-3 shrink-0" />
                        {presenceCopy.status.label[row.status]}
                      </span>
                    ) : null}
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-1 text-caption text-text-secondary">
                    <span aria-hidden="true" className="size-2 rounded-full bg-success" />
                    {presenceCopy.present}
                  </span>
                </button>
                {thank?.can(row.memberId) && (
                  <ThanksButton
                    variant="icon"
                    name={name}
                    onClick={() => thank.open({ id: row.memberId, displayName: name })}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
