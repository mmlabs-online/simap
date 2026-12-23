"use client";

import { useEffect, useRef, useState } from "react";
import { formatCountdown } from "@/lib/lottery/clock";
import { dueAnnouncements, type Announcement } from "@/lib/pet-battle/announce";
import { moveForKey } from "@/lib/pet-battle/keys";
import { phaseAt } from "@/lib/pet-battle/phase";
import type { FighterBattle } from "@/lib/pet-battle/view";
import { Button } from "../Button";
import { petBattleCopy } from "../copy/pet-battle";
import { LotteryDialog } from "../gaming/LotteryDialog";
import { useServerNow } from "../gaming/useServerNow";
import { matchView, secondsLeft } from "./MatchView";
import { resultView } from "./ResultView";
import { opponentName, otherSide, outcomeLine, resultText } from "./round-text";
import {
  acceptView,
  endedView,
  loadingView,
  noPetView,
  openView,
  waitingView,
  type ViewParts,
} from "./StakeViews";
import type { PetBattle } from "./usePetBattle";

const copy = petBattleCopy.sheet;

/** The text of the live region: a missed result and the next start come as one message. */
function announcementText(b: FighterBattle, due: Announcement, serverMs: number): string {
  const words = petBattleCopy.announce;
  const parts: string[] = [];
  if (due.result) {
    parts.push(words.result(due.result.no, outcomeLine(b, due.result)));
    const them = b[otherSide(b.you)];
    // HP is as of the latest round, so only that round's result states it.
    if (them && due.result.no === b.past.at(-1)?.no) {
      parts.push(words.hp(opponentName(b), b[b.you]!.hp, them.hp));
    }
  }
  if (due.start !== null && b.round) {
    parts.push(words.start(due.start, secondsLeft(b.round.deadlineAt, serverMs)));
  }
  if (due.end) {
    const { title, money } = resultText(b);
    parts.push(title, money);
  }
  return parts.join(" ");
}

/** The one pet battle dialog of the check-in page, and the chip that returns to a battle (GAM-09, GAM-11). */
export function PetBattleHost({ battle: b }: { battle: PetBattle }) {
  const { sheet } = b;
  const [stake, setStake] = useState("1");
  const open = sheet.kind !== "closed";
  useEffect(() => {
    if (!open) setStake("1");
  }, [open]);
  const expiresAt = sheet.kind === "waiting" ? sheet.battle.expiresAt : null;
  const match = sheet.kind === "match" || sheet.kind === "result" ? sheet.battle : null;
  // Rounds are 8 s long: the match ticks faster than the countdown of a waiting challenge.
  const now = useServerNow(b.clock, match !== null || expiresAt !== null, match ? 250 : 1000);
  const phase = match && now !== null ? phaseAt(match, now) : null;
  const giveUp = match && b.play.giveUp?.matchId === match.id ? b.play.giveUp.step : null;

  const bodyRef = useRef<HTMLDivElement>(null);
  const wasAsking = useRef(false);
  // The focused button can leave with its view: keep focus, and so the keyboard, inside the dialog.
  useEffect(() => {
    const el = bodyRef.current;
    const dialog = el?.closest("dialog");
    const asking = giveUp !== null;
    const before = wasAsking.current;
    wasAsking.current = asking;
    if (!el || !dialog) return;
    const lost = !dialog.contains(document.activeElement) || document.activeElement === dialog;
    const target =
      asking && !before
        ? dialog.querySelector<HTMLElement>("[data-keep-fighting]")
        : lost
          ? ((before && !asking ? dialog.querySelector<HTMLElement>("[data-give-up]") : null) ?? el)
          : null;
    target?.focus();
  });

  const [said, setSaid] = useState("");
  const saidKeys = useRef(new Set<string>());
  useEffect(() => {
    if (!open) return setSaid("");
    if (!match || !phase || now === null) return;
    const due = dueAnnouncements(match, phase, saidKeys.current);
    if (!due) return;
    for (const key of due.keys) saidKeys.current.add(key);
    setSaid(announcementText(match, due, now));
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Escape closes the give-up question first; preventing it keeps the dialog open.
    if (e.key === "Escape" && (giveUp === "asking" || giveUp === "failed")) {
      e.preventDefault();
      b.keepFighting();
      return;
    }
    if (sheet.kind !== "match") return;
    const move = moveForKey({ ...e.nativeEvent, key: e.key, code: e.code, target: e.target });
    if (!move) return;
    e.preventDefault();
    b.choose(move);
  };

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
      case "match":
      case "result": {
        // The round that ended the match is shown before the result.
        if (sheet.kind === "result" && phase?.kind !== "reveal") {
          return {
            title: copy.titles.ended,
            parts: resultView({ battle: sheet.battle, onClose: b.close }),
          };
        }
        return {
          title: phase?.kind === "ready" ? copy.titles.ready : copy.titles.match,
          parts: matchView({
            battle: sheet.battle,
            phase: phase!,
            serverMs: now!,
            play: b.play,
            onChoose: b.choose,
            onAskGiveUp: b.askGiveUp,
            onKeepFighting: b.keepFighting,
            onGiveUp: b.confirmGiveUp,
          }),
        };
      }
      case "ended":
        return {
          title: copy.titles.closed,
          parts: endedView({ reason: sheet.reason, onClose: b.close }),
        };
      default:
        return {
          title: copy.titles.match,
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
          scrimCloses={
            sheet.kind !== "waiting" && sheet.kind !== "match" && phase?.kind !== "reveal"
          }
          onKeyDown={onKeyDown}
        >
          <div ref={bodyRef} tabIndex={-1} className="flex flex-col gap-4 outline-none">
            <p aria-live="polite" className="sr-only">
              {said}
            </p>
            {shown.parts.body}
          </div>
        </LotteryDialog>
      )}
    </>
  );
}
