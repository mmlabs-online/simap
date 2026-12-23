"use client";

import { useEffect, useRef, useState } from "react";
import { formatCountdown } from "@/lib/lottery/clock";
import { Button } from "../Button";
import { petBattleCopy } from "../copy/pet-battle";
import { LotteryDialog } from "../gaming/LotteryDialog";
import { useServerNow } from "../gaming/useServerNow";
import {
  acceptView,
  endedView,
  loadingView,
  noPetView,
  openView,
  startedView,
  waitingView,
  type ViewParts,
} from "./StakeViews";
import type { PetBattle } from "./usePetBattle";

const copy = petBattleCopy.sheet;

/** The one pet battle dialog of the check-in page, and the chip that returns to a battle (GAM-09, GAM-11). */
export function PetBattleHost({ battle: b }: { battle: PetBattle }) {
  const { sheet } = b;
  const [stake, setStake] = useState("1");
  const open = sheet.kind !== "closed";
  useEffect(() => {
    if (!open) setStake("1");
  }, [open]);
  const expiresAt = sheet.kind === "waiting" ? sheet.battle.expiresAt : null;
  const now = useServerNow(b.clock, expiresAt !== null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // The focused button leaves with its view: keep focus, and so the keyboard, inside the dialog.
  useEffect(() => {
    const el = bodyRef.current;
    const dialog = el?.closest("dialog");
    if (el && dialog && !dialog.contains(document.activeElement)) el.focus();
  }, [sheet.kind, b.flow.busy]);

  const view = (): { title: string; parts: ViewParts } => {
    const failure = b.flow.failure;
    switch (sheet.kind) {
      case "open":
        return {
          title: copy.titles.open,
          parts: openView({
            me: sheet.me,
            stake,
            onStake: setStake,
            onSubmit: b.submitOpen,
            busy: b.flow.busy === "open",
            failure,
            openIt: b.openIt,
          }),
        };
      case "accept":
        return {
          title: copy.titles.accept,
          parts: acceptView({
            me: sheet.me,
            battle: sheet.battle,
            onSubmit: b.submitAccept,
            onClose: b.close,
            busy: b.flow.busy === "accept",
            failure,
            openIt: b.openIt,
          }),
        };
      case "no-pet":
        return { title: copy.titles.open, parts: noPetView() };
      case "waiting":
        return {
          title: copy.titles.waiting,
          parts: waitingView({
            battle: sheet.battle,
            left:
              expiresAt !== null && now !== null
                ? formatCountdown(Date.parse(expiresAt) - now)
                : null,
            onCancel: b.close,
          }),
        };
      case "started":
        return { title: copy.titles.started, parts: startedView({ onClose: b.close }) };
      case "ended":
        return {
          // No battle took place unless it finished.
          title: sheet.reason === "finished" ? copy.titles.ended : copy.titles.closed,
          parts: endedView({ reason: sheet.reason, onClose: b.close }),
        };
      default:
        return {
          title: copy.titles.started,
          parts: loadingView({ failed: b.loadFailed, onRetry: b.retry }),
        };
    }
  };
  const shown = open ? view() : null;

  return (
    <>
      {b.chip && (
        <Button
          variant="pixel"
          data-battle-chip=""
          onClick={b.chip}
          className="fixed bottom-[calc(--spacing(36)+env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 md:bottom-6"
        >
          {copy.chip}
        </Button>
      )}
      {shown && (
        <LotteryDialog
          open
          title={shown.title}
          onClose={b.close}
          footer={shown.parts.footer}
          closeLabel={copy.close}
          fallbackFocus="[data-map-arena], [data-battle-chip]"
          // A stray tap beside a phone dialog must not cancel a challenge.
          scrimCloses={sheet.kind !== "waiting" && sheet.kind !== "started"}
        >
          <div ref={bodyRef} tabIndex={-1} className="flex flex-col gap-4 outline-none">
            {shown.parts.body}
          </div>
        </LotteryDialog>
      )}
    </>
  );
}
