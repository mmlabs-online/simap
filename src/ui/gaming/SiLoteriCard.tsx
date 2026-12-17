"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { drawTimeLabel } from "@/lib/lottery/clock";
import {
  drawPhase,
  headlineDraw,
  myTicketGroups,
  panelMode,
  siLoteriCardVisible,
  splitMyResults,
} from "@/lib/lottery/panel";
import { prizeParts, ruleOf } from "@/lib/lottery/ticket-outcome";
import type { LotteryStateDto, MyResultDto } from "@/lib/lottery/types";
import { checkinRoomHref } from "@/lib/room-switcher";
import { Card } from "../Card";
import { lotteryCopy } from "../copy/lottery";
import { DrawCountdown, JackpotBlock, MyTickets, RuleLine } from "./LotteryParts";
import { SettledTicketBalls } from "./LotteryPanelParts";
import type { LotterySnapshot, LotteryStatus } from "./useLotteryState";
import { useServerNow } from "./useServerNow";

const copy = lotteryCopy;

/** The drawn number as three small balls, read as "Winning number 044". */
function WinningNumber({ number }: { number: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="sr-only">{copy.card.myResultNumber(number)}</span>
      <span aria-hidden="true" className="text-label">
        {copy.card.winningLabel}
      </span>
      <span aria-hidden="true" className="flex gap-1">
        {[...number].map((d, k) => (
          <span
            key={k}
            className="flex size-7 items-center justify-center rounded-full bg-pixel-primary text-label font-semibold tabular-nums text-on-action"
          >
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

function MyResults({ rows, serverMs }: { rows: readonly MyResultDto[]; serverMs: number }) {
  const [showAll, setShowAll] = useState(false);
  const listId = useId();
  const { shown, hiddenCount } = splitMyResults(rows, showAll);
  return (
    <section aria-label={copy.card.myResults} className="flex min-w-0 flex-col gap-1">
      <h3 className="text-caption text-text-secondary">{copy.card.myResults}</h3>
      {rows.length === 0 ? (
        <p className="text-label text-text-secondary">{copy.card.noMyResults}</p>
      ) : (
        <ul id={listId} className="flex flex-col">
          {shown.map((r) => (
            <li
              key={r.drawId}
              className="flex min-w-0 flex-col gap-1 border-b border-border py-2 break-words last:border-b-0"
            >
              <span className="text-caption text-text-secondary">
                {copy.card.myResultRow(r.drawNo, drawTimeLabel(r.drawAt, serverMs))}
              </span>
              <WinningNumber number={r.number} />
              {ruleOf(r) === "exact" && (
                <span className="text-caption text-text-secondary">{copy.results.exact}</span>
              )}
              <SettledTicketBalls tickets={r.myTickets} drawn={r.number} rule={ruleOf(r)} />
              <span className="text-label font-semibold">
                {r.prize > 0 ? copy.card.won(prizeParts(r)) : copy.card.lost}
              </span>
            </li>
          ))}
        </ul>
      )}
      {hiddenCount > 0 && (
        <button
          type="button"
          aria-expanded={showAll}
          aria-controls={listId}
          onClick={() => setShowAll((v) => !v)}
          className="min-h-11 w-fit cursor-pointer text-label font-semibold text-text-primary underline"
        >
          {showAll ? copy.card.showFewer : copy.card.showAll(hiddenCount)}
        </button>
      )}
    </section>
  );
}

/** The read-only SiLoteri card (GAM-05): draw, my tickets and results, a link to the kiosk. No Buy control. Pure view. */
export function SiLoteriCardView({
  state,
  serverMs,
}: {
  state: LotteryStateDto;
  serverMs: number;
}) {
  const titleId = useId();
  if (!siLoteriCardVisible(state)) return null;
  const mode = panelMode(state);
  const draw = headlineDraw(state);
  const showKiosk = state.kiosk !== null && !state.kioskClosed;
  return (
    <Card className="min-w-0 p-4 break-words">
      <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
        <h2 id={titleId} className="text-subtitle text-text-primary">
          {copy.card.title}
        </h2>
        <p className="text-caption text-text-secondary">{copy.fun}</p>
        {mode === "closed" && <p className="text-body font-semibold">{copy.closed}</p>}
        {draw && <JackpotBlock draw={draw} />}
        {draw && <RuleLine draw={draw} />}
        {mode === "open" && draw && (
          <DrawCountdown
            draw={draw}
            serverMs={serverMs}
            phase={drawPhase(draw, serverMs, state.settling)}
          />
        )}
        {mode === "pending" && draw && (
          <p className="text-label text-text-primary">
            {copy.pending(draw.drawNo, drawTimeLabel(draw.drawAt, serverMs))}
          </p>
        )}
        {mode !== "closed" && <MyTickets groups={myTicketGroups(state)} />}
        <MyResults rows={state.myResults} serverMs={serverMs} />
        {showKiosk && state.kiosk && (
          <Link
            href={checkinRoomHref("/checkin", state.kiosk.roomCode, null)}
            className="inline-flex min-h-11 w-fit items-center text-label font-semibold text-text-primary underline"
          >
            {copy.card.kiosk}
          </Link>
        )}
      </section>
    </Card>
  );
}

/** The container: ticks the server clock and hides the card until a state is read (an error shows nothing). */
export function SiLoteriCard({
  snapshot,
}: {
  snapshot: LotterySnapshot | null;
  status: LotteryStatus;
}) {
  const serverMs = useServerNow(snapshot?.clock ?? null, true);
  if (!snapshot || serverMs === null) return null;
  return <SiLoteriCardView state={snapshot.state} serverMs={serverMs} />;
}
