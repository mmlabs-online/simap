"use client";

import { useId, type ReactNode } from "react";
import type { WelcomeRoom } from "@/lib/checkin-popup";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { checkinPopupCopy as copy } from "../copy/checkin-popup";
import { Icon } from "../Icon";

export type CheckinWelcomeProps = {
  open: boolean;
  /** The member's seat rooms, then the open lobbies (PRE-02). */
  rooms: readonly WelcomeRoom[];
  selectedCode: string | null;
  busy: boolean;
  errorCode: string | null;
  onSelect: (code: string) => void;
  onCheckIn: (roomId: string) => void;
};

const DOTS = {
  backgroundImage: "radial-gradient(circle, var(--color-divider) 1px, transparent 1px)",
  backgroundSize: "16px 16px",
} as const;

/**
 * The check-in welcome card (PRE-02 as amended by D99): shown in place of the room view until the member checks
 * in. The member's pixel character, a greeting, one dropdown of the rooms where they have a seat, and one button.
 */
export function CheckinWelcome({
  name,
  character,
  rooms,
  selectedCode,
  busy,
  errorCode,
  onSelect,
  onCheckIn,
}: Omit<CheckinWelcomeProps, "open"> & { name: string | null; character: ReactNode }) {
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
        {selected && (
          <p className="max-w-md text-label font-normal text-text-secondary">
            {selected.seatCode === null
              ? copy.lobbyLine(selected.name)
              : copy.waiting(selected.name, selected.seatCode)}
          </p>
        )}
        <label htmlFor={selectId} className="sr-only">
          {copy.roomLabel}
        </label>
        <span className="flex min-h-control w-full max-w-xs items-center gap-2 rounded-lg border border-border bg-surface px-3">
          <Icon name="meeting_room" size={18} className="text-text-secondary" />
          <select
            id={selectId}
            value={selected?.code ?? ""}
            onChange={(e) => onSelect(e.target.value)}
            className="min-w-0 flex-1 cursor-pointer bg-transparent text-label text-text-primary outline-none"
          >
            {rooms.map((r) => (
              <option key={r.roomId} value={r.code}>
                {r.seatCode === null ? copy.lobbyOption(r.name) : r.name}
              </option>
            ))}
          </select>
        </span>
        {errorCode !== null && (
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(errorCode)}
          </p>
        )}
        <Button
          variant="pixel"
          size="lg"
          icon="check"
          disabled={busy || selected === null}
          aria-busy={busy}
          onClick={() => selected && onCheckIn(selected.roomId)}
        >
          {copy.checkInEnter}
          <Icon name="arrow_forward" size={20} />
        </Button>
      </section>
    </div>
  );
}
