"use client";

import { useEffect, useRef, useState } from "react";
import type { ServerClock } from "@/lib/lottery/clock";
import type { Box } from "@/lib/sprites/xidach-board";
import { evaluateHand, MAX_PLAYERS } from "@/lib/xidach/rules";
import {
  announceRound,
  type AnnounceMemory,
  type SceneEvent,
  type XidachScene,
} from "@/lib/xidach/scene";
import {
  handText,
  xidachMapCopy,
  xidachResultsSaid,
  xidachResultsSummary,
  xidachStateLine,
} from "../copy/xidach";
import { useServerNow } from "../gaming/useServerNow";

const copy = xidachMapCopy.label;

/** Only this re-renders each second. It stops at 0 s. */
function Seconds({ until, clock }: { until: number; clock: ServerClock }) {
  const now = useServerNow(clock, true, 1000) ?? clock.serverMs;
  return <>{copy.seconds(Math.max(0, Math.ceil((until - now) / 1000)))}</>;
}

/** A line whose first part is cut when it is long; what follows is never cut. */
function Cut({ first, rest }: { first: React.ReactNode; rest: React.ReactNode }) {
  return (
    <p className="flex min-w-0 justify-center whitespace-pre">
      <span className="min-w-0 truncate font-semibold">{first}</span>
      <span className="shrink-0">{rest}</span>
    </p>
  );
}

function Lines({ scene, clock }: { scene: XidachScene; clock: ServerClock }) {
  const { banker, phase, range, until, players } = scene;
  if (phase === "finished") {
    const hand = banker.cards ? evaluateHand(banker.cards) : null;
    const results = xidachResultsSummary(players);
    return (
      <>
        <Cut
          first={banker.name}
          rest={
            hand && (
              <>
                {" · "}
                <span lang={hand.kind === "points" ? undefined : "vi"}>{handText(hand)}</span>
              </>
            )
          }
        />
        <Cut first={results.text} rest={results.more} />
      </>
    );
  }
  const drawing = phase === "banker" ? copy.bankerDrawing : copy.playersDrawing;
  return (
    <>
      <Cut
        first={banker.name}
        rest={range ? copy.bankerBets(range.min, range.max) : copy.isBanker}
      />
      <p className="truncate text-center">
        {range ? copy.joined(players.length, MAX_PLAYERS) : drawing}
        {until !== null && <Seconds until={until} clock={clock} />}
      </p>
    </>
  );
}

/** The two lines over the table: decoration for the eye; `XidachStateLine` is what a screen reader reads. */
export function XidachBoard({
  scene,
  at,
  clock,
}: {
  scene: XidachScene;
  at: Box;
  clock: ServerClock;
}) {
  return (
    <div
      aria-hidden="true"
      data-map-xidach-board={scene.phase}
      className="pointer-events-none absolute z-20 flex justify-center"
      style={{ left: at.x, top: at.y, width: at.w, height: at.h }}
    >
      {/* As wide as its words, so it covers no more of the room than it needs. */}
      <div className="flex max-w-full min-w-0 flex-col justify-center rounded-md border border-divider bg-surface px-2 text-caption leading-4 text-text-primary shadow-pixel">
        <Lines scene={scene} clock={clock} />
      </div>
    </div>
  );
}

/** The round in words, without the seconds; not live. */
export function XidachStateLine({ scene }: { scene: XidachScene }) {
  return (
    <p data-map-xidach-state="" className="sr-only">
      {xidachStateLine(scene)}
    </p>
  );
}

function said(event: SceneEvent, scene: XidachScene): string {
  const { banker, range, players } = scene;
  if (event === "opened") {
    return range ? xidachMapCopy.said.opened(banker.name, range.min, range.max) : "";
  }
  return event === "dealt" ? xidachMapCopy.said.dealt : xidachResultsSaid(players);
}

/**
 * One polite line for a spectator: a round opened, dealt and its result, once each. `loaded`: the table of the shown
 * room has been read.
 */
export function XidachAnnouncer({ scene, loaded }: { scene: XidachScene | null; loaded: boolean }) {
  const memory = useRef<AnnounceMemory | null>(null);
  const [line, setLine] = useState("");
  useEffect(() => {
    if (!loaded) {
      memory.current = null;
      setLine("");
      return;
    }
    const step = announceRound(memory.current, scene);
    memory.current = step.memory;
    if (step.event && scene) setLine(said(step.event, scene));
    else if (!scene || scene.you !== "spectator") setLine("");
  }, [scene, loaded]);
  return (
    <p role="status" data-map-xidach-said="" className="sr-only">
      {line}
    </p>
  );
}
