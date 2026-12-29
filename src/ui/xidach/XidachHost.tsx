"use client";

import { useEffect, useRef, useState } from "react";
import { openDefaults, type OpenFields } from "@/lib/xidach/sheet";
import { Button } from "../Button";
import { xidachSheetCopy } from "../copy/xidach";
import { LotteryDialog } from "../gaming/LotteryDialog";
import { useServerNow } from "../gaming/useServerNow";
import type { ViewParts } from "../pet-battle/StakeViews";
import { betView } from "./BetView";
import { openView } from "./OpenView";
import { endedView, loadingView } from "./sheet-parts";
import type { Xidach } from "./useXidach";
import { waitingView } from "./WaitingView";

const copy = xidachSheetCopy;

const secondsUntil = (deadlineAt: string | null, now: number | null): number | null =>
  deadlineAt === null || now === null
    ? null
    : Math.max(0, Math.ceil((Date.parse(deadlineAt) - now) / 1000));

/** The one xì dách dialog of the check-in page, and the chip that returns to an own round (GAM-16). */
export function XidachHost({ xidach: x }: { xidach: Xidach }) {
  const { sheet, chip } = x;
  const open = sheet.kind !== "closed";
  const [typed, setTyped] = useState<Partial<OpenFields>>({});
  const [bet, setBet] = useState<string | null>(null);
  useEffect(() => {
    if (open) return;
    setTyped({});
    setBet(null);
  }, [open]);

  const deadlineAt =
    sheet.kind === "bet" || sheet.kind === "waiting"
      ? sheet.round.deadlineAt
      : (chip?.deadlineAt ?? null);
  const now = useServerNow(chip?.clock ?? x.clock, deadlineAt !== null, 250);
  const seconds = secondsUntil(deadlineAt, now);

  const bodyRef = useRef<HTMLDivElement>(null);
  const shownKind = useRef<string | null>(null);
  // The first field gets the focus; a focused control that leaves with its view hands it to the body.
  useEffect(() => {
    const el = bodyRef.current;
    const dialog = el?.closest("dialog");
    if (!el || !dialog) {
      shownKind.current = null;
      return;
    }
    const changed = shownKind.current !== sheet.kind;
    shownKind.current = sheet.kind;
    const first = changed ? dialog.querySelector<HTMLElement>("[data-xidach-first]") : null;
    if (first) return first.focus();
    if (!dialog.contains(document.activeElement) || document.activeElement === dialog) el.focus();
  });

  /* The banker hears of each new player once. */
  const [said, setSaid] = useState("");
  const seen = useRef<{ roundId: string; count: number } | null>(null);
  const waiting = sheet.kind === "waiting" && sheet.round.you === "banker" ? sheet.round : null;
  useEffect(() => {
    if (!waiting) {
      seen.current = null;
      setSaid("");
      return;
    }
    const prev = seen.current;
    seen.current = { roundId: waiting.id, count: waiting.players.length };
    const last = waiting.players.at(-1);
    if (last && prev?.roundId === waiting.id && waiting.players.length > prev.count) {
      setSaid(copy.waiting.joined(last.name, waiting.players.length));
    }
  }, [waiting]);

  const view = (): { title: string; parts: ViewParts } => {
    const { busy, failure, locked } = x.flow;
    switch (sheet.kind) {
      case "open": {
        const sent = locked?.kind === "open" ? locked.body : null;
        const fields = sent
          ? {
              minBet: String(sent.minBet),
              maxBet: String(sent.maxBet),
              bank: String(sent.bank),
            }
          : { ...openDefaults(sheet.me.balance), ...typed };
        return {
          title: copy.titles.open,
          parts: openView({
            balance: sheet.me.balance,
            fields,
            onField: (name, text) => setTyped((prev) => ({ ...prev, [name]: text })),
            onSubmit: x.submitOpen,
            busy: busy === "open",
            locked: sent !== null,
            failure,
            openIt: x.openIt,
          }),
        };
      }
      case "bet": {
        const sent = locked?.kind === "bet" ? locked.body : null;
        return {
          title: copy.titles.bet(sheet.round.banker.name),
          parts: betView({
            balance: sheet.me.balance,
            round: sheet.round,
            value: sent ? String(sent.bet) : (bet ?? String(sheet.round.minBet)),
            onValue: setBet,
            onSubmit: x.submitBet,
            busy: busy === "bet",
            locked: sent !== null,
            failure,
            openIt: x.openIt,
            seconds,
          }),
        };
      }
      case "waiting":
        return {
          title:
            sheet.round.you === "banker" && sheet.round.players.length === 0
              ? copy.titles.waitingPlayers
              : copy.titles.waitingDeal,
          parts: waitingView({
            round: sheet.round,
            seconds,
            busy,
            failure,
            closeCancels: x.closeCancels,
            onDeal: x.deal,
            onCancel: x.cancel,
          }),
        };
      case "ended":
        return {
          title: copy.titles.ended,
          parts: endedView({ reason: sheet.reason, onClose: x.close }),
        };
      // SIM-286 shows the play and the result.
      default:
        return {
          title: copy.titles.round,
          parts: loadingView({ failed: x.loadFailed, onRetry: x.retry }),
        };
    }
  };
  const shown = open ? view() : null;

  return (
    <>
      {chip && (
        // Above the place of the pet battle chip, so the two never overlap.
        <Button
          variant="pixel"
          data-xidach-chip=""
          onClick={chip.press}
          className="fixed bottom-[calc(--spacing(50)+env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 md:bottom-20"
        >
          <span>
            {copy.chip.back} <span lang="vi">{copy.chip.game}</span>
            {seconds !== null && copy.chip.left(seconds)}
          </span>
        </Button>
      )}
      {shown && (
        <LotteryDialog
          open
          title={shown.title}
          onClose={x.close}
          footer={shown.parts.footer}
          closeLabel={copy.close}
          fallbackFocus="[data-map-xidach], [data-xidach-chip]"
          // A stray tap beside a phone dialog must not cancel a round.
          scrimCloses={sheet.kind !== "waiting" && x.flow.busy === null}
          // No keys of our own: with a handler, the footer of a short screen scrolls with the body.
          onKeyDown={() => {}}
        >
          {/* Focused by script only, so it draws no ring. */}
          <div ref={bodyRef} tabIndex={-1} className="flex flex-col gap-4 outline-none!">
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
