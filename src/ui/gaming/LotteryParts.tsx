"use client";

import { drawTimeLabel, formatCountdown } from "@/lib/lottery/clock";
import type { DrawPhase, TicketGroup } from "@/lib/lottery/panel";
import { ruleOf } from "@/lib/lottery/ticket-outcome";
import type { ResultDto, UnsettledDrawDto } from "@/lib/lottery/types";
import { CLIP } from "../clip";
import { cookies } from "../copy/cookies";
import { lotteryCopy } from "../copy/lottery";
import { BALL_CHIP } from "./BallPicker";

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

/** The rule line of a draw (GAM-05, OQ-298): the same text on the panel, the Buy sheet and the card. */
export function RuleLine({ draw }: { draw: UnsettledDrawDto }) {
  return (
    <p className="text-caption text-text-secondary">
      {copy.rule.line(ruleOf(draw), draw.twoDigitPrize ?? 0)}
    </p>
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

function ResultRow({ r, serverMs }: { r: ResultDto; serverMs: number }) {
  const time = drawTimeLabel(r.drawAt, serverMs);
  const anyOrder = ruleOf(r) === "any_order";
  const twoDigit = r.twoDigitPrize ?? 0;
  return (
    <li className="flex min-h-11 flex-col items-start gap-1 border-b border-border px-4 py-3 last:border-b-0">
      <span className="text-caption text-text-secondary">{copy.results.row(r.drawNo, time)}</span>
      <span className="sr-only">{copy.results.number(r.number)}</span>
      <span aria-hidden="true" className="flex gap-1">
        {r.number.split("").map((d, i) => (
          <span key={i} className={BALL_CHIP}>
            {d}
          </span>
        ))}
      </span>
      <span className={`text-label ${CLIP}`}>
        {r.winners !== null && r.winners.length > 0
          ? copy.results.winners(r.winners)
          : copy.results.winnerCount(r.winningTicketCount)}
        {r.winningTicketCount > 0 ? ` · ${copy.results.prize(r.prizePerTicket)}` : ""}
      </span>
      {anyOrder && twoDigit > 0 && (r.twoDigitTicketCount ?? 0) > 0 && (
        <span className="text-label text-text-secondary">
          {copy.results.twoDigit(r.twoDigitTicketCount ?? 0, twoDigit)}
        </span>
      )}
      {!anyOrder && <span className="text-caption text-text-secondary">{copy.results.exact}</span>}
    </li>
  );
}

/** The last settled draws: draw no. and time, the number, winners and prize (GAM-05). No hash, salt or check steps (D213). */
export function ResultsList({
  results,
  serverMs,
}: {
  results: readonly ResultDto[];
  serverMs: number;
}) {
  return (
    <section aria-label={copy.results.title} className="flex flex-col gap-1">
      <h3 className="text-caption text-text-secondary">{copy.results.title}</h3>
      {results.length === 0 ? (
        <p className="text-label text-text-secondary">{copy.results.empty}</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-xl border border-border">
          {results.map((r) => (
            <ResultRow key={r.id} r={r} serverMs={serverMs} />
          ))}
        </ul>
      )}
    </section>
  );
}
