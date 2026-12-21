import type { WhosHereRow } from "@/lib/presence/whos-here";
import type { Atlas } from "../roomlayout/loadAtlas";
import { Button } from "../Button";
import { GiftButton, type GiftControl } from "../gifts/GiftButton";
import { ThanksButton, type ThanksControl } from "../kudos/ThanksButton";
import { presenceCopy } from "../copy/presence";
import { StatusIcon } from "../presence/StatusIcon";
import { ChatAvatar } from "./ChatAvatar";

/** The "Online" list of one room (member cards). Pure: rows, state and handlers come from props. */
export function WhosHere({
  status,
  rows,
  stale,
  atlas,
  onFocus,
  onFocusMember,
  onRetry,
  thank,
  gift,
  photoUrl,
}: {
  status: "loading" | "ready" | "error";
  rows: readonly WhosHereRow[];
  stale: boolean;
  atlas: Atlas | null;
  onFocus: (seatCode: string) => void;
  /** A lobby row (PRE-16): centres the map on the member's character. */
  onFocusMember: (memberId: string) => void;
  onRetry: () => void;
  /** Thanks (PTS-07): a sibling Thank button on other members' rows. */
  thank?: ThanksControl;
  /** Gift cookies (PTS-16): a sibling button after Thanks. */
  gift?: GiftControl;
  /** The member's profile photo URL, or null; absent = the pixel head everywhere (D227). */
  photoUrl?: (memberId: string) => string | null;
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
                key={`${row.memberId}:${row.seatCode ?? "lobby"}`}
                className="flex items-center rounded-lg border border-border bg-surface"
              >
                <button
                  type="button"
                  disabled={!row.focusable}
                  aria-label={
                    row.seatCode === null
                      ? presenceCopy.focusLobbyLabel(
                          name,
                          row.status ? presenceCopy.status.label[row.status] : null,
                        )
                      : presenceCopy.focusLabel(
                          name,
                          row.seatCode,
                          row.status ? presenceCopy.status.label[row.status] : null,
                        )
                  }
                  onClick={() =>
                    row.seatCode !== null ? onFocus(row.seatCode) : onFocusMember(row.memberId)
                  }
                  className="flex min-h-control min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left enabled:cursor-pointer enabled:hover:bg-canvas disabled:cursor-not-allowed transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out"
                >
                  <span className="relative shrink-0">
                    <ChatAvatar
                      photoUrl={photoUrl?.(row.memberId) ?? null}
                      atlas={atlas}
                      character={row.character}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-success ring-2 ring-surface"
                    />
                    <span className="sr-only">{presenceCopy.present}</span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-label font-semibold text-text-primary">
                      {name}
                    </span>
                    <span className="text-caption text-text-secondary">
                      <span className="whitespace-nowrap">
                        {row.seatCode ?? presenceCopy.lobby}
                      </span>{" "}
                      · <time dateTime={row.checkedInAt}>{row.time}</time>
                      {row.source === "provider" ? (
                        <span className="whitespace-nowrap"> · {presenceCopy.source.provider}</span>
                      ) : null}
                      {row.focusable ? null : <> · {presenceCopy.notOnMap}</>}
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
                </button>
                {thank?.can(row.memberId) && (
                  <ThanksButton
                    variant="icon"
                    name={name}
                    onClick={() => thank.open({ id: row.memberId, displayName: name })}
                  />
                )}
                {gift?.can(row.memberId) && (
                  <GiftButton
                    variant="icon"
                    name={name}
                    onClick={() => gift.open({ id: row.memberId, displayName: name })}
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
