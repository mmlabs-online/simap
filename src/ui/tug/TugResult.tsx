"use client";

import { useEffect, useId, useRef, useState } from "react";
import { WAVE_FRAME_MS } from "@/lib/sprites/wave";
import { tugSheetCopy as copy } from "../copy/tug";
import { Button } from "../Button";
import { resultWords } from "./announce";
import type { MemberPose } from "./member-figure";
import type { TugState } from "./play-flow";
import { FOOTER_SIZES, matchPoses, TimeBar, Track, TugHeading } from "./TugMatch";
import { TugStage, type TugArt } from "./TugStage";

/** The wave of a winner: the second frame every other step. */
function useWave(on: boolean): number {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => setFrame((f) => 1 - f), WAVE_FRAME_MS);
    return () => window.clearInterval(timer);
  }, [on]);
  return frame;
}

/** The scene of a finished match, laid out as the match was, so the sheet does not move when it ends. */
export function TugResult(p: { state: TugState; art: TugArt; reducedMotion: boolean }) {
  const { state } = p;
  const game = state.game!;
  const status = state.phase === "result" ? state.result?.status : undefined;
  const wave = useWave(status === "won" && !p.reducedMotion);
  const over = resultWords(state) !== null;

  // While checking, the match stands as it was: no winner is shown before the answer.
  const poses = !over
    ? matchPoses(game, p.reducedMotion)
    : status === "won"
      ? { pose: "lose", member: (wave ? "win1" : "win0") as MemberPose }
      : status === "lost"
        ? { pose: "win", member: "lose" as MemberPose }
        : { pose: "pull.0", member: "stand" as MemberPose };
  return (
    <>
      <TugHeading game={game} />
      <TimeBar tick={game.match.tick} />
      <TugStage
        art={p.art}
        opponent={game.play.opponent}
        pose={poses.pose}
        member={poses.member}
        pos={game.match.pos}
        slack={over}
        still={p.reducedMotion}
      />
      <Track pos={game.match.pos} opponent={game.play.opponent} />
    </>
  );
}

/** Checking, the server's result or why there is none (GAM-20 *Result*), where the button was. */
export function TugResultFooter(p: { state: TugState; onAgain: () => void; onDone: () => void }) {
  const { state } = p;
  const status = state.phase === "result" ? state.result?.status : undefined;
  const sending = state.phase === "sending";
  const again = sending && state.net === "retrying";
  const words = resultWords(state);
  const shown = words ?? (again ? copy.sendingAgain : null);
  const heading = useRef<HTMLHeadingElement>(null);
  const detailId = useId();
  const title = words?.title;
  // The heading and not a button: a player who is still pressing Space must not dismiss or pay again.
  useEffect(() => {
    if (title) heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    // At least as high as the match's footer; long words on a small screen make it higher.
    <div className="flex min-h-(--tug-footer) flex-col gap-2 tight:min-h-0" style={FOOTER_SIZES}>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 text-center">
        <h3
          ref={heading}
          tabIndex={-1}
          data-tug-first=""
          aria-describedby={shown?.detail ? detailId : undefined}
          className={`text-balance outline-none ${
            status === "won"
              ? "text-title font-bold text-success"
              : status === "lost"
                ? "text-title font-bold"
                : "text-subtitle"
          }`}
        >
          {shown ? shown.title : copy.checking}
        </h3>
        {shown?.detail && (
          <p id={detailId} className="text-body text-balance text-text-secondary">
            {shown.detail}
          </p>
        )}
      </div>
      {/* No new start while a result is on the way; the words need the room then. */}
      {!again && (
        <Button size="lg" fullWidth disabled={!state.ready || sending} onClick={p.onAgain}>
          {copy.again}
        </Button>
      )}
      <Button size="lg" variant="outlined" fullWidth disabled={!state.ready} onClick={p.onDone}>
        {sending ? copy.close : copy.done}
      </Button>
    </div>
  );
}
