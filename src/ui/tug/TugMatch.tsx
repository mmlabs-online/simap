"use client";

import { useEffect, useRef } from "react";
import type { IconName } from "@/lib/icons";
import { tugPose } from "@/lib/sprites/tug";
import {
  TUG_LINE,
  TUG_MATCH_TICKS,
  TUG_TICK_MS,
  type TugEventKind,
  type TugOpponentId,
} from "@/lib/tug/rules";
import { tugCue } from "@/lib/tug/schedule";
import { tugOpponentNames, tugSheetCopy as copy } from "../copy/tug";
import { Icon } from "../Icon";
import type { MemberPose } from "./member-figure";
import type { TugGame } from "./play-flow";
import { TugStage, type TugArt } from "./TugStage";
import type { TugButtonProps } from "./useTug";

export const CUE_ICON: Record<TugEventKind, IconName> = {
  nap: "bedtime",
  yank: "warning",
  burst: "graphic_eq",
  heavier: "arrow_downward",
};

/** Red: brace. Green: pull. Amber: keep going, harder. */
const TONE: Record<TugEventKind, { warn: string; act: string; border: string }> = {
  nap: {
    warn: "border-success bg-success-tint text-success",
    act: "border-success bg-success text-surface",
    border: "border-success",
  },
  yank: {
    warn: "border-danger bg-danger-tint text-danger",
    act: "border-danger bg-danger text-surface",
    border: "border-danger",
  },
  burst: {
    warn: "border-danger bg-danger-tint text-danger",
    act: "border-danger bg-danger text-surface",
    border: "border-danger",
  },
  heavier: {
    warn: "border-warning bg-warning-tint text-warning",
    act: "border-warning bg-warning text-surface",
    border: "border-warning",
  },
};

const secondsLeft = (tick: number) => Math.ceil(((TUG_MATCH_TICKS - tick) * TUG_TICK_MS) / 1000);

/** The poses of both sides at a moment of the match. */
export function matchPoses(
  game: TugGame,
  reducedMotion: boolean,
): { pose: string; member: MemberPose } {
  const { match, play, pulls } = game;
  const cue = tugCue(match.schedule, match.tick);
  return {
    pose: tugPose(play.opponent, cue, match.tick, reducedMotion),
    // The legs step once for every counted pull.
    member: match.braced ? "brace" : !reducedMotion && pulls % 2 ? "pull1" : "pull0",
  };
}

/** The opponent's name over the drawing. */
export function TugHeading({ game }: { game: TugGame }) {
  const { opponent, reward } = game.play;
  return (
    <p className="flex flex-none items-baseline justify-between gap-2 squat:hidden">
      <span className="text-subtitle">{tugOpponentNames[opponent]}</span>
      <span className="text-label text-text-secondary">
        {game.beaten ? copy.paysNone : copy.pays(reward)}
      </span>
    </p>
  );
}

/** Where the rope is: the member wins when the knot reaches the left end. */
export function Track({ pos, opponent }: { pos: number; opponent: TugOpponentId }) {
  const at = 50 - (Math.max(-TUG_LINE, Math.min(TUG_LINE, pos)) / TUG_LINE) * 50;
  return (
    <div aria-hidden="true" data-tug-track={pos} className="flex flex-none flex-col gap-1">
      <div className="relative mx-3 h-6">
        <span className="absolute inset-x-0 top-1/2 -mt-1 h-2 rounded-full bg-ink-tint" />
        <span className="absolute top-0 left-0 -ml-1 h-6 w-1.5 rounded bg-success" />
        <span className="absolute top-0 right-0 -mr-1 h-6 w-1.5 rounded bg-danger" />
        <span className="absolute top-1 left-1/2 -ml-px h-4 w-0.5 bg-text-secondary" />
        <span
          data-tug-marker=""
          className="absolute top-0 -ml-3 size-6 rounded-full border-4 border-surface bg-workspace-action shadow-card transition-[left] duration-100 ease-linear"
          style={{ left: `${at}%` }}
        />
      </div>
      <p className="flex justify-between text-caption font-semibold squat:hidden">
        <span className="text-success">{copy.you}</span>
        <span className="text-danger">{tugOpponentNames[opponent]}</span>
      </p>
    </div>
  );
}

/** The button gets lower with the screen: 144 px where there is room, 80 px at least. */
export const FOOTER_SIZES = {
  "--tug-button": "clamp(5rem, 18dvh, 9rem)",
  // The warning, a gap and the button.
  "--tug-footer": "calc(4.5rem + var(--tug-button))",
} as React.CSSProperties;

/** The time left, as a bar and in seconds. */
export function TimeBar({ tick }: { tick: number }) {
  const left = secondsLeft(tick);
  return (
    <div className="flex flex-none items-center gap-3 tight:hidden">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-tint">
        <div
          className={`h-full rounded-full ${left <= 3 ? "bg-danger" : "bg-workspace-action"}`}
          style={{ width: `${(1 - tick / TUG_MATCH_TICKS) * 100}%` }}
        />
      </div>
      <span
        role="timer"
        aria-label={copy.timeLeft}
        aria-live="off"
        className="w-10 text-right text-label tabular-nums"
      >
        {copy.seconds(left)}
      </span>
    </div>
  );
}

/** The countdown or the running match, above the button (GAM-21). */
export function TugMatch(p: { game: TugGame; art: TugArt; reducedMotion: boolean }) {
  const { match, play, countdown } = p.game;
  const cue = countdown > 0 ? null : tugCue(match.schedule, match.tick);
  const { pose, member } = matchPoses(p.game, p.reducedMotion);
  return (
    <>
      <TugHeading game={p.game} />
      <TimeBar tick={match.tick} />
      <TugStage
        art={p.art}
        opponent={play.opponent}
        pose={pose}
        member={member}
        pos={match.pos}
        still={p.reducedMotion}
        frame={cue ? TONE[cue.kind].border : undefined}
      >
        {countdown > 0 && (
          <span
            aria-hidden="true"
            data-tug-countdown={countdown}
            className="absolute top-1 left-2 flex flex-col items-center rounded-xl bg-text-primary px-4 py-1 text-surface"
          >
            <span className="text-display font-bold">{countdown}</span>
            <span className="text-label">{copy.getReady}</span>
          </span>
        )}
        {countdown === 0 && match.tick < 12 && !cue && (
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-2 text-center text-display font-bold text-workspace-action"
          >
            {copy.go}
          </span>
        )}
        {cue && (
          <span
            aria-hidden="true"
            className={`absolute top-1 left-1/2 flex size-10 -translate-x-1/2 items-center justify-center rounded-full border-2 ${TONE[cue.kind][cue.stage]}`}
          >
            <Icon name={CUE_ICON[cue.kind]} filled size={26} />
          </span>
        )}
        {match.braced && countdown === 0 && (
          <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-text-primary px-2 py-1 text-caption font-bold text-surface">
            <Icon name="back_hand" filled size={14} />
            {copy.braced}
          </span>
        )}
      </TugStage>
      <Track pos={match.pos} opponent={play.opponent} />
    </>
  );
}

/** The warning and the one big button: they stay in view, and the warning is never under the thumb. */
export function TugMatchFooter(p: {
  game: TugGame;
  held: boolean;
  button: TugButtonProps;
  reducedMotion: boolean;
}) {
  const { match, mode, countdown } = p.game;
  const cue = countdown > 0 ? null : tugCue(match.schedule, match.tick);
  const ref = useRef<HTMLButtonElement>(null);
  // Focus on the button, so Space never presses the close button.
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div className="flex flex-col gap-2" style={FOOTER_SIZES}>
      <div className="flex h-16 flex-none items-center justify-center tight:h-12">
        {countdown > 0 ? (
          <p className="text-center text-subtitle text-balance">
            {/* One sentence a line. */}
            {copy.howTo[mode].split(/(?<=\.) /).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </p>
        ) : cue ? (
          <p
            data-tug-cue={`${cue.kind} ${cue.stage}`}
            className={`flex h-full w-full items-center justify-center gap-3 rounded-xl border-4 px-3 ${TONE[cue.kind][cue.stage]}`}
          >
            <Icon name={CUE_ICON[cue.kind]} filled size={32} />
            <span className="text-subtitle font-bold text-balance narrow:text-label">
              {copy.cue[mode][cue.kind][cue.stage]}
            </span>
          </p>
        ) : null}
      </div>
      <button
        ref={ref}
        type="button"
        data-tug-button=""
        {...p.button}
        className={[
          "flex h-(--tug-button) tight:h-16 w-full flex-none cursor-pointer touch-none select-none flex-col items-center justify-center gap-2 rounded-2xl border-8 text-on-action tight:gap-0",
          p.held ? "bg-workspace-action-hover" : "bg-workspace-action",
          p.held && !p.reducedMotion ? "scale-95" : "",
          cue ? TONE[cue.kind].border : "border-transparent",
        ].join(" ")}
      >
        {/* Wrapped: the icon font's own `display` beats a utility on the icon. */}
        <span className="squat:hidden">
          <Icon name="touch_app" filled size={44} />
        </span>
        <span className="px-2 text-subtitle font-bold text-balance narrow:text-label">
          {copy.button[mode]}
        </span>
      </button>
    </div>
  );
}
