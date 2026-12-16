"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
import type { LotteryStateDto } from "@/lib/lottery/types";
import { Button, IconButton } from "../Button";
import { lotteryCopy } from "../copy/lottery";
import type { PointsMemberApi } from "../points/points-member-api";
import { DrawCountdown, JackpotBlock, MyTickets, ResultsList } from "./LotteryParts";
import { LotteryBuyForm } from "./LotteryBuyForm";
import type { LotteryApi } from "./lottery-api";
import type { LotterySnapshot, LotteryStatus } from "./useLotteryState";
import { useLotteryBuy } from "./useLotteryBuy";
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
  /** The Buy area, rendered by the container only when the gate shows. */
  buyArea?: ReactNode;
  onClose: () => void;
  onRetry: () => void;
  /** A result row open from the start. */
  openResultId?: string;
};

/** The SiLoteri panel (GAM-05): everyone sees the draw and results; the Buy area only near the kiosk. Pure view. */
export function LotteryPanelView(p: LotteryPanelViewProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnScrim = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!p.open || !el) return;
    const previous = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => {
      el.close();
      const target =
        previous && previous.isConnected && previous !== document.body
          ? previous
          : document.querySelector<HTMLElement>("[data-map-kiosk]");
      target?.focus?.();
    };
  }, [p.open]);

  if (!p.open) return null;

  const s = p.state;
  const serverMs = p.serverMs;
  const mode = s ? panelMode(s) : null;
  const draw = s ? headlineDraw(s) : null;
  const phase = s && draw && serverMs !== null ? drawPhase(draw, serverMs, s.settling) : null;
  const gate = s ? buyGate(s, p.viewer) : null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        p.onClose();
      }}
      onPointerDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        if (pressedOnScrim.current && e.target === e.currentTarget) p.onClose();
        pressedOnScrim.current = false;
      }}
      className="m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] max-w-md overflow-hidden rounded-2xl bg-surface p-0 text-text-primary shadow-dialog"
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex flex-none items-center justify-between gap-2 px-6 pt-4 pb-2">
          <h2 id={titleId} className="text-subtitle text-text-primary">
            {copy.title}
          </h2>
          <IconButton icon="close" label={copy.close} onClick={p.onClose} />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6">
          <p className="text-caption text-text-secondary">{copy.fun}</p>
          <p aria-live="polite" className="sr-only">
            {p.announce}
          </p>

          {p.status === "loading" && (
            <p className="text-label text-text-secondary">{copy.loading}</p>
          )}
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
              {draw && <JackpotBlock draw={draw} />}
              {draw && phase && mode === "open" && (
                <DrawCountdown draw={draw} serverMs={serverMs} phase={phase} />
              )}
              {draw && (
                <section aria-label={copy.commitment} className="flex flex-col gap-1">
                  <h3 className="text-caption text-text-secondary">{copy.commitment}</h3>
                  <code className="text-caption break-all">{draw.commitment}</code>
                </section>
              )}
              {!p.viewer.superAdmin && mode !== "closed" && (
                <MyTickets groups={myTicketGroups(s)} />
              )}
              {gate?.show === true && p.buyArea}
              {gate && !gate.show && gate.reason !== "closed" && (
                <p className="text-label text-text-primary">{copy.gate[gate.reason]}</p>
              )}
              <ResultsList
                results={s.results}
                orgId={s.orgId}
                serverMs={serverMs}
                openId={p.openResultId}
              />
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

function BuyArea({
  snapshot,
  serverMs,
  lotteryApi,
  pointsApi,
  refresh,
}: {
  snapshot: LotterySnapshot;
  serverMs: number;
  lotteryApi: LotteryApi;
  pointsApi: PointsMemberApi;
  refresh: () => void;
}) {
  const { state } = snapshot;
  const selling = state.selling!;
  const buy = useLotteryBuy({
    lotteryApi,
    pointsApi,
    selling,
    maxTickets: state.maxTicketsPerMember,
    phase: drawPhase(selling, serverMs, state.settling),
    refresh,
  });
  return <LotteryBuyForm buy={buy} />;
}

export type LotteryPanelProps = {
  open: boolean;
  snapshot: LotterySnapshot | null;
  status: LotteryStatus;
  refresh: () => void;
  viewer: Viewer;
  lotteryApi: LotteryApi;
  pointsApi: PointsMemberApi;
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
  useEffect(() => {
    if (drawAt === null || serverMs === null) {
      prevMs.current = null;
      return;
    }
    const ms = Date.parse(drawAt) - serverMs;
    const cue = countdownCue(prevMs.current, ms);
    prevMs.current = ms;
    if (cue) setAnnounce(copy.cue[cue]);
  }, [drawAt, serverMs]);

  const gateShows = state !== null && buyGate(state, p.viewer).show;
  return (
    <LotteryPanelView
      open
      status={p.status}
      state={state}
      serverMs={serverMs}
      viewer={p.viewer}
      announce={announce}
      buyArea={
        gateShows && p.snapshot && serverMs !== null ? (
          <BuyArea
            snapshot={p.snapshot}
            serverMs={serverMs}
            lotteryApi={p.lotteryApi}
            pointsApi={p.pointsApi}
            refresh={p.refresh}
          />
        ) : null
      }
      onClose={p.onClose}
      onRetry={p.refresh}
    />
  );
}

/** The SiLoteri panel container: mounts only while open, so nothing ticks and no Buy state is held while it is closed. */
export function LotteryPanel(p: LotteryPanelProps) {
  return p.open ? <OpenPanel {...p} /> : null;
}
