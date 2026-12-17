"use client";

import { useEffect, useRef, useState } from "react";
import { countdownCue, drawTimeLabel, type ServerClock } from "@/lib/lottery/clock";
import {
  buyGate,
  drawPhase,
  headlineDraw,
  myTicketGroups,
  newResult,
  panelMode,
  type Viewer,
} from "@/lib/lottery/panel";
import { ruleOf } from "@/lib/lottery/ticket-outcome";
import type { LotteryStateDto } from "@/lib/lottery/types";
import { Button } from "../Button";
import { lotteryCopy } from "../copy/lottery";
import { ResultsList } from "./LotteryParts";
import { InfoRow, PanelHero, SettledTicketBalls, TicketBalls } from "./LotteryPanelParts";
import { LotteryDialog } from "./LotteryDialog";
import type { LotterySnapshot, LotteryStatus } from "./useLotteryState";
import { useServerNow } from "./useServerNow";

const copy = lotteryCopy;

export type LotteryPanelViewProps = {
  open: boolean;
  status: LotteryStatus;
  state: LotteryStateDto | null;
  /** The server time now; null before the first read. */
  serverMs: number | null;
  viewer: Viewer;
  /** Text for the one polite live region (cues and the result, each once). */
  announce: string;
  onClose: () => void;
  onRetry: () => void;
};

/** The SiLoteri panel (GAM-05): everyone sees the draw and results; buying is on the Buy sheet (GAM-05). Pure view. */
export function LotteryPanelView(p: LotteryPanelViewProps) {
  if (!p.open) return null;

  const s = p.state;
  const serverMs = p.serverMs;
  const mode = s ? panelMode(s) : null;
  const draw = s ? headlineDraw(s) : null;
  const phase = s && draw && serverMs !== null ? drawPhase(draw, serverMs, s.settling) : null;
  const gate = s ? buyGate(s, p.viewer) : null;
  // The newest settled draw, when I held tickets in it: each ticket shows its outcome (GAM-05).
  const mine = s?.myResults[0];
  const justSettled =
    mine && mine.myTickets.length > 0 && s?.results[0]?.id === mine.drawId ? mine : null;

  return (
    <LotteryDialog open title={copy.title} onClose={p.onClose}>
      <p aria-live="polite" className="sr-only">
        {p.announce}
      </p>

      {p.status === "loading" && <p className="text-label text-text-secondary">{copy.loading}</p>}
      {p.status === "error" && (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-label text-danger">
            {copy.loadError}
          </p>
          <Button variant="tonal" onClick={p.onRetry}>
            {copy.retry}
          </Button>
        </div>
      )}

      {s && serverMs !== null && (
        <>
          {mode === "closed" && <p className="text-body font-semibold">{copy.closed}</p>}
          {mode === "pending" && draw && (
            <p className="text-body font-semibold">
              {copy.pending(draw.drawNo, drawTimeLabel(draw.drawAt, serverMs))}
            </p>
          )}
          {draw && (
            <PanelHero draw={draw} serverMs={serverMs} phase={mode === "open" ? phase : null} />
          )}
          {!p.viewer.superAdmin && mode !== "closed" && <TicketBalls groups={myTicketGroups(s)} />}
          {!p.viewer.superAdmin && justSettled && (
            <section
              aria-label={copy.myTicketsGroup(justSettled.drawNo)}
              className="flex flex-col gap-1"
            >
              <span className="text-caption text-text-secondary">
                {copy.myTicketsGroup(justSettled.drawNo)}
              </span>
              <SettledTicketBalls
                tickets={justSettled.myTickets}
                drawn={justSettled.number}
                rule={ruleOf(justSettled)}
              />
            </section>
          )}
          {gate && !gate.show && gate.reason !== "closed" && (
            <InfoRow>{copy.gate[gate.reason]}</InfoRow>
          )}
          <ResultsList results={s.results} serverMs={serverMs} />
        </>
      )}
    </LotteryDialog>
  );
}

export type LotteryPanelProps = {
  open: boolean;
  snapshot: LotterySnapshot | null;
  status: LotteryStatus;
  refresh: () => void;
  viewer: Viewer;
  onClose: () => void;
};

function OpenPanel(p: LotteryPanelProps) {
  const clock: ServerClock | null = p.snapshot?.clock ?? null;
  const serverMs = useServerNow(clock, true);
  const [announce, setAnnounce] = useState("");
  const prevState = useRef<LotteryStateDto | null>(null);
  const prevMs = useRef<number | null>(null);
  const state = p.snapshot?.state ?? null;

  // The result is announced once, when a state read brings a new newest draw.
  useEffect(() => {
    if (!state) return;
    const r = newResult(prevState.current, state);
    prevState.current = state;
    if (r) setAnnounce(copy.announceResult(r.drawNo, r.number));
  }, [state]);

  // The countdown is announced at 5 minutes and 1 minute only.
  const draw = state ? headlineDraw(state) : null;
  const drawAt = draw?.drawAt ?? null;
  const interval = state?.settings.intervalMinutes ?? 0;
  useEffect(() => {
    if (drawAt === null || serverMs === null) {
      prevMs.current = null;
      return;
    }
    const ms = Date.parse(drawAt) - serverMs;
    const cue = countdownCue(prevMs.current, ms, interval);
    prevMs.current = ms;
    if (cue) setAnnounce(copy.cue[cue]);
  }, [drawAt, serverMs, interval]);

  return (
    <LotteryPanelView
      open
      status={p.status}
      state={state}
      serverMs={serverMs}
      viewer={p.viewer}
      announce={announce}
      onClose={p.onClose}
      onRetry={p.refresh}
    />
  );
}

/** The SiLoteri panel container: mounts only while open, so nothing ticks and no Buy state is held while it is closed. */
export function LotteryPanel(p: LotteryPanelProps) {
  return p.open ? <OpenPanel {...p} /> : null;
}
