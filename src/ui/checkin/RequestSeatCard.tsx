"use client";

import { useId, type ReactNode } from "react";
import type { PendingRequestLine } from "@/lib/request-card";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { checkinPopupCopy } from "../copy/checkin-popup";
import { Icon } from "../Icon";

const copy = checkinPopupCopy.requestCard;

const DOTS = {
  backgroundImage: "radial-gradient(circle, var(--color-divider) 1px, transparent 1px)",
  backgroundSize: "16px 16px",
} as const;

export type RequestSeatCardProps = {
  name: string | null;
  character: ReactNode;
  rooms: readonly { id: string; code: string; name: string; lobby: boolean }[];
  selectedCode: string | null;
  pending: readonly PendingRequestLine[];
  onSelect: (code: string) => void;
  onChoose: (code: string) => void;
  /** Check in to the selected lobby (PRE-16); `busy` and `errorCode` belong to that call. */
  onCheckInLobby: (roomId: string, code: string) => void;
  busy: boolean;
  errorCode: string | null;
};

/**
 * The Request-a-seat card (PRE-02, D109): shown in place of the welcome card to a member with no seat. The pixel
 * character, a greeting, one dropdown of the open rooms, the member's pending requests and "Choose a seat".
 */
export function RequestSeatCard({
  name,
  character,
  rooms,
  selectedCode,
  pending,
  onSelect,
  onChoose,
  onCheckInLobby,
  busy,
  errorCode,
}: RequestSeatCardProps) {
  const titleId = useId();
  const selectId = useId();
  const selected = rooms.find((r) => r.code === selectedCode) ?? rooms[0] ?? null;

  return (
    <div className="page-content max-w-none!">
      <section
        aria-labelledby={titleId}
        style={DOTS}
        className="flex flex-col items-center gap-5 rounded-lg border border-divider bg-tile px-4 py-8 text-center sm:py-12"
      >
        <p className="rounded-sm border border-border bg-surface px-3 py-1 font-mono text-caption uppercase tracking-widest text-text-secondary">
          {copy.quest}
        </p>
        <div className="flex size-28 items-center justify-center border-4 border-border bg-surface shadow-card">
          {character}
        </div>
        <h1 id={titleId} className="text-display font-semibold text-text-primary">
          {copy.greeting(name)}
        </h1>
        {selected === null ? (
          <p className="max-w-md text-label font-normal text-text-secondary">{copy.noRooms}</p>
        ) : (
          <>
            <p className="max-w-md text-label font-normal text-text-secondary">{copy.intro}</p>
            {pending.length > 0 && (
              <ul className="flex max-w-md flex-col gap-1 text-label font-normal text-text-secondary">
                {pending.map((p) => (
                  <li key={p.id}>{copy.pendingLine(p.seatCode, p.roomName)}</li>
                ))}
              </ul>
            )}
            <label htmlFor={selectId} className="sr-only">
              {copy.roomLabel}
            </label>
            <span className="flex min-h-control w-full max-w-xs items-center gap-2 rounded-lg border border-border bg-surface px-3">
              <Icon name="meeting_room" size={18} className="text-text-secondary" />
              <select
                id={selectId}
                value={selected.code}
                onChange={(e) => onSelect(e.target.value)}
                className="min-w-0 flex-1 cursor-pointer bg-transparent text-label text-text-primary outline-none"
              >
                {rooms.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.lobby ? checkinPopupCopy.lobbyOption(r.name) : r.name}
                  </option>
                ))}
              </select>
            </span>
            {errorCode !== null && (
              <p role="alert" className="text-label font-semibold text-danger">
                {apiErrorMessage(errorCode)}
              </p>
            )}
            {selected.lobby ? (
              <Button
                variant="pixel"
                size="lg"
                icon="login"
                disabled={busy}
                aria-busy={busy}
                onClick={() => onCheckInLobby(selected.id, selected.code)}
              >
                {copy.checkInLobby}
                <Icon name="arrow_forward" size={20} />
              </Button>
            ) : (
              <Button
                variant="pixel"
                size="lg"
                icon="chair"
                onClick={() => onChoose(selected.code)}
              >
                {copy.choose}
                <Icon name="arrow_forward" size={20} />
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
