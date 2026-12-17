"use client";

import type { ReactNode } from "react";
import { drawTimeLabel, formatCountdown } from "@/lib/lottery/clock";
import type { DrawPhase, TicketGroup } from "@/lib/lottery/panel";
import { matchedDigitMask } from "@/lib/lottery/match";
import { sortByOutcome, ticketOutcome } from "@/lib/lottery/ticket-outcome";
import type { MatchRule, MyResultDto, UnsettledDrawDto } from "@/lib/lottery/types";
import { cookies } from "../copy/cookies";
import { lotteryCopy } from "../copy/lottery";
import { Icon } from "../Icon";
import { BALL_CHIP } from "./BallPicker";
import { RuleLine } from "./LotteryParts";

const copy = lotteryCopy;

/**
 * The panel's hero card: the jackpot large, then (while sales are open) the draw pill with draw no., time (UTC+7) and the
 * live countdown, and the ticket price small. The ticking text is hidden from screen readers; a static line carries the
 * draw time and the panel's live region announces only the 5 and 1 minute cues.
 */
export function PanelHero({
  draw,
  serverMs,
  phase,
}: {
  draw: UnsettledDrawDto;
  serverMs: number;
  /** Null hides the draw pill and the price (the draw is not open for sales). */
  phase: DrawPhase | null;
}) {
  const time = drawTimeLabel(draw.drawAt, serverMs);
  const left = formatCountdown(Date.parse(draw.drawAt) - serverMs);
  return (
    <section
      aria-label={copy.jackpot}
      className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-4"
    >
      <h3 className="text-caption text-text-secondary">{copy.jackpot}</h3>
      <p className="text-title font-semibold text-text-primary">
        {draw.jackpotPending ? copy.jackpotPending(draw.drawNo - 1) : cookies(draw.jackpot)}
      </p>
      <RuleLine draw={draw} />
      {phase && (
        <>
          <p className="sr-only">{copy.drawSr(draw.drawNo, time)}</p>
          <div
            aria-hidden="true"
            className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border px-3 py-2"
          >
            <span className="text-label text-text-primary">{copy.draw(draw.drawNo, time)}</span>
            <span className="text-label font-semibold tabular-nums text-text-primary">
              {phase === "drawing"
                ? copy.phase.drawing
                : phase === "salesClosed"
                  ? `${copy.phase.salesClosed}${left ? ` · ${left}` : ""}`
                  : `${copy.drawsIn} ${left ?? "00:00"}`}
            </span>
          </div>
          <p className="text-caption text-text-secondary">{copy.price(draw.ticketPrice)}</p>
        </>
      )}
    </section>
  );
}

/** The caller's numbers in the open draws as ball chips (SIM-223 ball style). Leading zeros kept. */
export function TicketBalls({ groups }: { groups: TicketGroup[] }) {
  return (
    <section aria-label={copy.myTickets} className="flex flex-col gap-1">
      <h3 className="text-caption text-text-secondary">{copy.myTickets}</h3>
      {groups.length === 0 ? (
        <p className="text-label text-text-secondary">{copy.noTickets}</p>
      ) : (
        groups.map((g) => (
          <div key={g.kind} className="flex flex-col gap-1">
            <span className="text-caption text-text-secondary">
              {copy.myTicketsGroup(g.drawNo)}
            </span>
            <ul aria-label={copy.myTickets} className="m-0 flex list-none flex-wrap gap-2 p-0">
              {g.numbers.map((n) => (
                <li key={n} className={BALL_CHIP}>
                  {n}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

/** A muted info row: a decorative icon and real text. */
export function InfoRow({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-label text-text-secondary">
      <Icon name="info" size={20} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * My tickets of a settled draw (GAM-05 "marks, once settled"): jackpot tickets first, then 2-digit tickets, then the
 * rest, each with a text badge and its matched digits in bold and underlined (never colour alone).
 */
export function SettledTicketBalls({
  tickets,
  drawn,
  rule,
}: {
  tickets: MyResultDto["myTickets"];
  drawn: string;
  rule: MatchRule;
}) {
  return (
    <ul aria-label={copy.myTickets} className="m-0 flex list-none flex-wrap gap-2 p-0">
      {sortByOutcome(tickets).map((t) => {
        const outcome = ticketOutcome(t);
        const mask = matchedDigitMask(t.number, drawn, rule);
        return (
          <li
            key={t.number}
            aria-label={copy.ticketSr(t.number, outcome)}
            className="flex items-center gap-1"
          >
            <span aria-hidden="true" className={`${BALL_CHIP} gap-px`}>
              {t.number.split("").map((d, i) => (
                <span key={i} className={mask[i] ? "font-bold underline" : "font-normal"}>
                  {d}
                </span>
              ))}
            </span>
            {outcome !== "lost" && (
              <span aria-hidden="true" className="text-caption font-semibold text-text-primary">
                {outcome === "won" ? copy.badge.jackpot : copy.badge.twoDigits}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
