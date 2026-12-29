"use client";

import { useEffect, useRef } from "react";
import { tugSheetCopy as copy } from "../copy/tug";
import { LotteryDialog } from "../gaming/LotteryDialog";
import { useReducedMotion } from "../roomlayout/useReducedMotion";
import { announceTug } from "./announce";
import { TugChoose, TugChooseFooter } from "./TugChoose";
import { TugLeave } from "./TugLeave";
import { TugMatch, TugMatchFooter } from "./TugMatch";
import { TugResult, TugResultFooter } from "./TugResult";
import type { TugArt } from "./TugStage";
import type { Tug } from "./useTug";

/**
 * Fast taps and long presses must not zoom, scroll, select or open a menu while `on` (GAM-21 *Phone*). `inside` is any
 * element of the sheet.
 */
function useNoGestures(inside: React.RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const dialog = inside.current?.closest("dialog");
    if (!on || !dialog) return;
    const root = document.documentElement;
    const set = (el: HTMLElement, name: string, value: string) => {
      const before = el.style.getPropertyValue(name);
      el.style.setProperty(name, value);
      return () => el.style.setProperty(name, before);
    };
    const undo = [
      set(dialog, "touch-action", "none"),
      set(dialog, "user-select", "none"),
      set(dialog, "-webkit-user-select", "none"),
      set(dialog, "-webkit-touch-callout", "none"),
      set(root, "overscroll-behavior", "none"),
    ];
    const menu = (e: Event) => e.preventDefault();
    dialog.addEventListener("contextmenu", menu);
    window.getSelection()?.removeAllRanges();
    // The sheet's body keeps the place it was scrolled to on the choose list; it cannot be scrolled back by touch.
    if (inside.current?.parentElement) inside.current.parentElement.scrollTop = 0;
    return () => {
      for (const u of undo) u();
      dialog.removeEventListener("contextmenu", menu);
    };
  }, [inside, on]);
}

/** The one dialog of a tug-of-war play: choose, match and result (GAM-21). */
export function TugHost({ tug, art }: { tug: Tug; art: TugArt }) {
  const { state } = tug;
  const reducedMotion = useReducedMotion();
  const live = useRef<HTMLParagraphElement>(null);
  const { phase, game } = state;
  const done = phase === "result" || phase === "failed";
  useNoGestures(live, phase === "playing" || phase === "sending" || (done && !state.ready));

  const choosing = phase === "choosing" || phase === "paying";
  // A close the browser forces must not end a match or hide a result that was just shown.
  const guarded =
    phase === "paying" || phase === "playing" || ((phase === "sending" || done) && !state.ready);
  const forced = (dialog: HTMLDialogElement) => {
    tug.ask();
    dialog.querySelector<HTMLElement>("[data-tug-first]")?.focus();
  };
  const footer = state.leaving ? (
    <TugLeave
      unconfirmed={phase === "paying"}
      ready={state.leaveReady}
      onStay={tug.stay}
      onLeave={tug.leave}
    />
  ) : choosing ? (
    state.me && <TugChooseFooter state={state} onPay={tug.pay} onRetry={tug.retry} />
  ) : phase === "playing" && game ? (
    <TugMatchFooter game={game} held={tug.held} button={tug.button} reducedMotion={reducedMotion} />
  ) : (
    <TugResultFooter state={state} onAgain={tug.again} onDone={tug.close} />
  );

  return (
    <LotteryDialog
      open={phase !== "closed"}
      title={copy.title}
      onClose={tug.close}
      footer={footer}
      scrimCloses={phase !== "paying" && phase !== "playing"}
      onForcedClose={guarded ? forced : undefined}
      // Back to **Play** on the map, or to the map so that the arrow keys walk.
      fallbackFocus={["[data-map-tug]", "[data-map-frame]"]}
    >
      <p ref={live} aria-live="assertive" aria-atomic="true" className="sr-only">
        {announceTug(state)}
      </p>
      {choosing ? (
        <TugChoose
          state={state}
          sheetUrl={art.sheetUrl}
          onSelect={tug.select}
          onHold={tug.setHold}
          onRetry={tug.again}
        />
      ) : phase === "playing" && game ? (
        <TugMatch game={game} art={art} reducedMotion={reducedMotion} />
      ) : game ? (
        <TugResult state={state} art={art} reducedMotion={reducedMotion} />
      ) : null}
    </LotteryDialog>
  );
}
