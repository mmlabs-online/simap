"use client";

import { useId, useState } from "react";
import { drawTimeLabel, formatCountdown } from "@/lib/lottery/clock";
import type { DrawPhase, TicketGroup } from "@/lib/lottery/panel";
import type { ResultDto, UnsettledDrawDto } from "@/lib/lottery/types";
import { CLIP } from "../clip";
import { cookies } from "../copy/cookies";
import { lotteryCopy } from "../copy/lottery";

const copy = lotteryCopy;

/** The jackpot in cookies, or a note while an earlier draw has not settled (GAM-02). */
export function JackpotBlock({ draw }: { draw: UnsettledDrawDto }) {
  return (
    <section aria-label={copy.jackpot} className="flex flex-col gap-1">
      <h3 className="text-caption text-text-secondary">{copy.jackpot}</h3>
      <p className="text-subtitle font-semibold text-text-primary">
        {draw.jackpotPending ? copy.jackpotPending(draw.drawNo - 1) : cookies(draw.jackpot)}
      </p>
    </section>
  );
}

/**
 * The draw number and time (UTC+7) with a live countdown. The ticking text is hidden from screen readers; a static line
 * carries the draw time, and the panel's live region announces only the 5 and 1 minute cues.
 */
export function DrawCountdown({
  draw,
  serverMs,
  phase,
}: {
  draw: UnsettledDrawDto;
  serverMs: number;
  phase: DrawPhase;
}) {
  const time = drawTimeLabel(draw.drawAt, serverMs);
  const left = formatCountdown(Date.parse(draw.drawAt) - serverMs);
  return (
    <section className="flex flex-col gap-1">
      <p className="sr-only">{copy.drawSr(draw.drawNo, time)}</p>
      <div aria-hidden="true" className="flex flex-col gap-1">
        <p className="text-label text-text-primary">{copy.draw(draw.drawNo, time)}</p>
        <p className="text-body font-semibold tabular-nums text-text-primary">
          {phase === "drawing"
            ? copy.phase.drawing
            : phase === "salesClosed"
              ? `${copy.phase.salesClosed}${left ? ` · ${left}` : ""}`
              : `${copy.drawsIn} ${left ?? "00:00"}`}
        </p>
      </div>
      <p className="text-caption text-text-secondary">{copy.price(draw.ticketPrice)}</p>
    </section>
  );
}

/** The caller's numbers in the open draws. Nothing when there are none. */
export function MyTickets({ groups }: { groups: TicketGroup[] }) {
  return (
    <section aria-label={copy.myTickets} className="flex flex-col gap-1">
      <h3 className="text-caption text-text-secondary">{copy.myTickets}</h3>
      {groups.length === 0 ? (
        <p className="text-label text-text-secondary">{copy.noTickets}</p>
      ) : (
        groups.map((g) => (
          <div key={g.kind} className="flex flex-wrap items-center gap-1">
            <span className="text-caption text-text-secondary">
              {copy.myTicketsGroup(g.drawNo)}
            </span>
            {g.numbers.map((n) => (
              <span
                key={n}
                className="rounded-md border border-border px-2 py-1 text-label tabular-nums"
              >
                {n}
              </span>
            ))}
          </div>
        ))
      )}
    </section>
  );
}

function ResultRow({
  r,
  orgId,
  serverMs,
  initiallyOpen,
}: {
  r: ResultDto;
  orgId: string;
  serverMs: number;
  initiallyOpen: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const detailId = useId();
  const time = drawTimeLabel(r.drawAt, serverMs);
  return (
    <li className="border-b border-border last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full cursor-pointer flex-col items-start gap-1 py-2 text-left"
      >
        <span className="text-caption text-text-secondary">{copy.results.row(r.drawNo, time)}</span>
        <span className="text-body font-semibold tabular-nums">
          {copy.results.number(r.number)}
        </span>
        <span className={`text-label ${CLIP}`}>
          {r.winners !== null && r.winners.length > 0
            ? copy.results.winners(r.winners)
            : copy.results.winnerCount(r.winningTicketCount)}
          {r.winningTicketCount > 0 ? ` · ${copy.results.prize(r.prizePerTicket)}` : ""}
        </span>
      </button>
      <div id={detailId} hidden={!open} className="flex flex-col gap-1 pb-3">
        <p className="text-caption text-text-secondary">{copy.results.saltLabel}</p>
        <code className="text-caption break-all">{r.salt}</code>
        <p className="text-caption text-text-secondary">{copy.results.hashLabel}</p>
        <code className="text-caption break-all">{r.commitment}</code>
        <p className="text-caption text-text-secondary">
          {copy.results.howToCheck(orgId, r.drawNo, r.number, r.salt)}
        </p>
      </div>
    </li>
  );
}

/** The last settled draws, each expandable to its number, salt and hash (GAM-05, OQ-262). */
export function ResultsList({
  results,
  orgId,
  serverMs,
  openId,
}: {
  results: readonly ResultDto[];
  orgId: string;
  serverMs: number;
  /** A row open from the start (tests and deep links). */
  openId?: string;
}) {
  return (
    <section aria-label={copy.results.title} className="flex flex-col gap-1">
      <h3 className="text-caption text-text-secondary">{copy.results.title}</h3>
      {results.length === 0 ? (
        <p className="text-label text-text-secondary">{copy.results.empty}</p>
      ) : (
        <ul className="flex flex-col">
          {results.map((r) => (
            <ResultRow
              key={r.id}
              r={r}
              orgId={orgId}
              serverMs={serverMs}
              initiallyOpen={r.id === openId}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
