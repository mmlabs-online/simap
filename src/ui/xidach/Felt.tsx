/* The card table on top of the waiting, play and result sheets (GAM-16 *The look*). Nothing here moves. */
import type { ReactNode } from "react";
import type { FeltTone, Outcome } from "@/lib/xidach/look";
import type { Result } from "@/lib/xidach/rules";
import { MARK_LINES } from "@/lib/xidach/table-art";
import { xidachPlayCopy } from "../copy/xidach";
import { Icon } from "../Icon";
import type { ViewParts } from "../pet-battle/StakeViews";

/** `lead`: the first row, beside the countdown, fold and X. `header`: what follows on the felt. */
export type XidachParts = ViewParts & { lead?: ReactNode; header?: ReactNode };

const TONES: Record<FeltTone, string> = {
  table: "bg-felt",
  idle: "bg-felt-idle",
  lost: "bg-felt-lost",
  tie: "bg-felt-tie",
};

/** The felt and its wooden rim. The focus ring of everything on it is white. */
export const feltClass = (tone: FeltTone): string =>
  `relative flex-none rounded-t-2xl text-on-action inset-ring-5 inset-ring-felt-rim [--color-focus:var(--color-on-action)] ${TONES[tone]}`;

/** For an icon button on the felt. */
export const FELT_ICON = "text-on-action! enabled:hover:bg-felt-pill!";

const DISCS: Record<Result, string> = {
  win: "fill-success",
  lose: "fill-danger",
  tie: "fill-text-secondary",
};

/** Tick, cross or equals on a disc: the marks of the map. Decoration beside the word. */
export function ResultMark({ result }: { result: Result }) {
  return (
    <svg aria-hidden="true" width={16} height={16} viewBox="-1 -1 2 2" className="shrink-0">
      <circle r={1} className={DISCS[result]} />
      <path
        d={MARK_LINES[result]
          .map((line) => line.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(""))
          .join("")}
        fill="none"
        strokeWidth={0.24}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-surface"
      />
    </svg>
  );
}

const TAPES: Record<Outcome, string> = {
  win: "bg-tape-win text-felt-ink",
  lose: "bg-felt-alert text-on-action",
  tie: "bg-tape-tie text-felt-ink",
  even: "bg-tape-tie text-felt-ink",
};

/** The viewer's result in one look. The heading of the sheet says it in words to a screen reader. */
export function Tape({ outcome }: { outcome: Outcome }) {
  return (
    <p
      aria-hidden="true"
      data-xidach-tape=""
      className={`-rotate-3 border-2 border-felt-ink px-3 text-title font-bold whitespace-nowrap uppercase shadow-pixel ${TAPES[outcome]}`}
    >
      {xidachPlayCopy.tape[outcome]}
    </p>
  );
}

/** The one countdown of the first row; `last` = the last seconds of the viewer's turn. */
export function TimerPill({ seconds, last }: { seconds: number; last: boolean }) {
  return (
    <p
      role="timer"
      className={`flex flex-none items-center gap-1 rounded-full px-2 py-1 text-label whitespace-nowrap tabular-nums ${last ? "bg-on-action font-bold text-felt-alert" : "bg-felt-pill font-semibold text-on-action"}`}
    >
      {last && <Icon name="schedule" size={18} />}
      {xidachPlayCopy.timeLeft(seconds)}
    </p>
  );
}
