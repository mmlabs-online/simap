"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { announce } from "@/lib/xidach/announce";
import { feltTone, isLastSeconds } from "@/lib/xidach/look";
import { evaluateHand } from "@/lib/xidach/rules";
import { openDefaults, ownHand, turnOf } from "@/lib/xidach/sheet";
import { Button } from "../Button";
import { xidachPlayCopy, xidachSaidText, xidachSheetCopy } from "../copy/xidach";
import { focusTarget, LotteryDialog } from "../gaming/LotteryDialog";
import { useServerNow } from "../gaming/useServerNow";
import { betView } from "./BetView";
import { FELT_ICON, feltClass, TimerPill, type XidachParts } from "./Felt";
import { EMPTY_DRAFT, nextDraft } from "./form-draft";
import { openView } from "./OpenView";
import { focusMove, type Shell } from "./panel-rules";
import { HandValueText, playView } from "./PlayView";
import { createQuickLines, type QuickChat } from "./quick-lines";
import { QuickLines } from "./QuickLines";
import { revealView } from "./RevealView";
import { endedView, loadingView } from "./sheet-parts";
import type { Xidach } from "./useXidach";
import { waitingView } from "./WaitingView";
import { XidachPanel } from "./XidachPanel";

const copy = xidachSheetCopy;

/** After the sheet closes: the table's button, the chip, or the map itself, so the arrow keys still walk. */
export const XIDACH_FOCUS = [
  "[data-map-xidach]",
  "[data-xidach-chip]",
  "[data-map-frame]",
] as const;

const secondsUntil = (deadlineAt: string | null, now: number | null): number | null =>
  deadlineAt === null || now === null
    ? null
    : Math.max(0, Math.ceil((Date.parse(deadlineAt) - now) / 1000));

/** The own hand in the folded panel's narrow line: points are the number alone on screen. */
function FoldedValue({ cards }: { cards: Parameters<typeof evaluateHand>[0] }) {
  const { kind, total } = evaluateHand(cards);
  const words = xidachPlayCopy.points(total);
  if (kind !== "points") return <HandValueText cards={cards} />;
  return (
    <>
      {total}
      <span className="sr-only">{words.slice(String(total).length)}</span>
    </>
  );
}

/** The one xì dách sheet of the check-in page, dialog or panel, and the chip that returns to an own round (GAM-16). */
export function XidachHost({
  xidach: x,
  arrival = "",
  panelIn = null,
  quick = null,
}: {
  xidach: Xidach;
  /** The arrival at the own chair while the sheet is open: the map behind it cannot be heard (GAM-16). */
  arrival?: string;
  /** Where the panel of a wide screen goes (`useXidach`'s `panel`); null on a narrow one. */
  panelIn?: HTMLElement | null;
  /** The chat of the quick lines; null = no row. */
  quick?: QuickChat | null;
}) {
  const { sheet, chip } = x;
  const open = sheet.kind !== "closed";
  const [{ typed, bet }, setDraft] = useState(EMPTY_DRAFT);
  const { pending: sending } = x.flow;
  useEffect(() => {
    setDraft((draft) => nextDraft(draft, sheet.kind, sending));
  }, [sheet.kind, sending]);

  const deadlineAt =
    sheet.kind === "bet" ||
    sheet.kind === "waiting" ||
    sheet.kind === "play" ||
    sheet.kind === "result"
      ? sheet.round.deadlineAt
      : (chip?.deadlineAt ?? null);
  const now = useServerNow(chip?.clock ?? x.clock, deadlineAt !== null, 250);
  const seconds = secondsUntil(deadlineAt, now);

  const bodyRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const [news, setNews] = useState("");
  const [said, setSaid] = useState("");
  const shell: Shell = !open ? "closed" : x.asPanel ? "panel" : "dialog";
  const wide = panelIn !== null;
  // What the focus follows: the view, and in play also whose turn it is. A read never moves it.
  const viewKey =
    sheet.kind === "play"
      ? `play:${sheet.round.id}:${turnOf(sheet.round) === "act"}`
      : sheet.kind === "result"
        ? `result:${sheet.round.id}`
        : sheet.kind;

  /* The focus of the panel, and at its changes to and from the dialog. A change of the round moves none of it. */
  const inside = useRef(false);
  const last = useRef({ shell, byHand: x.byHand });
  const tookOutside = useRef(false);
  /** The view that moved from the panel into the dialog: its text takes the focus, not a control. */
  const swappedView = useRef<string | null>(null);
  useEffect(() => {
    const was = last.current;
    last.current = { shell, byHand: x.byHand };
    const move = focusMove({
      was: was.shell,
      now: shell,
      byHand: was.byHand !== x.byHand,
      inside: inside.current,
      lost: document.activeElement === document.body,
      narrowed: !wide,
      tookOutside: tookOutside.current,
    });
    if (was.shell !== shell) {
      tookOutside.current = move === "body" && !inside.current;
      swappedView.current = move === "body" ? viewKey : null;
      if (shell !== "panel") inside.current = false;
    }
    if (move === "section") sectionRef.current?.focus();
    if (move === "opener") focusTarget(null, XIDACH_FOCUS, document)?.focus();
  });
  // Old lines are not read again from the other place.
  useEffect(() => {
    setSaid("");
    setNews("");
  }, [wide]);
  // A new view moves the focus to its first control. Keyed on the view alone, so React's second run of the effects
  // in development comes after the dialog's and lands on the same control.
  useEffect(() => {
    const el = bodyRef.current;
    const dialog = el?.closest("dialog");
    if (!el || !dialog) return;
    if (swappedView.current === viewKey) {
      el.setAttribute("autofocus", "");
      return el.focus();
    }
    swappedView.current = null;
    const first = dialog.querySelector<HTMLElement>("[data-xidach-first]");
    if (first) {
      // For a dialog that opens again (React's second effect run in development): `showModal` looks for this.
      first.setAttribute("autofocus", "");
      return first.focus();
    }
    if (viewKey.startsWith("play:") || !dialog.contains(document.activeElement)) el.focus();
  }, [viewKey, shell]);
  // A focused control that leaves with its view hands the focus to the body.
  useEffect(() => {
    const el = bodyRef.current;
    const dialog = el?.closest("dialog");
    if (!el || !dialog) return;
    if (!dialog.contains(document.activeElement) || document.activeElement === dialog) el.focus();
  });

  /* Each new own card, the banker's turn, the last seconds and the result are said once. */
  const heard = useRef(new Set<string>());
  const played = sheet.kind === "play" || sheet.kind === "result" ? sheet.round : null;
  const serverDrew = played !== null && x.play.timedOut === played.id;
  useEffect(() => {
    if (!played) {
      setNews("");
      return;
    }
    const { events, keys } = announce({ said: heard.current, round: played, seconds, serverDrew });
    if (keys.length === 0) return;
    for (const key of keys) heard.current.add(key);
    setNews(xidachSaidText(events, played));
  }, [played, seconds, serverDrew]);

  /* The banker hears of each new player once. */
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

  const view = (): { title: string; parts: XidachParts } => {
    const { busy, failure, locked, pending, blocked } = x.flow;
    const panel = x.asPanel ? (x.folded ? "folded" : "open") : undefined;
    switch (sheet.kind) {
      case "open": {
        const sent = pending?.kind === "open" ? pending.body : null;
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
            onField: (name, text) =>
              setDraft((draft) => ({ ...draft, typed: { ...draft.typed, [name]: text } })),
            onSubmit: x.submitOpen,
            busy: busy === "open",
            locked: locked !== null || sent !== null,
            blocked,
            failure,
            openIt: x.openIt,
            onLast: x.showLast,
          }),
        };
      }
      case "bet": {
        const sent = pending?.kind === "bet" ? pending.body : null;
        return {
          title: copy.titles.bet(sheet.round.banker.name),
          parts: betView({
            balance: sheet.me.balance,
            round: sheet.round,
            value: sent ? String(sent.bet) : (bet ?? String(sheet.round.minBet)),
            onValue: (text) => setDraft((draft) => ({ ...draft, bet: text })),
            onSubmit: x.submitBet,
            busy: busy === "bet",
            locked: locked !== null || sent !== null,
            blocked,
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
            // A read can show this round before the open that made it is answered: nothing can be sent until then.
            busy: busy ?? (blocked ? "open" : null),
            failure,
            closeCancels: x.closeCancels,
            panel,
            onDeal: x.deal,
            onCancel: x.cancel,
          }),
        };
      case "ended":
        return {
          title: copy.titles.ended,
          parts: endedView({ reason: sheet.reason, onClose: x.close, quiet: x.asPanel }),
        };
      case "play":
        return {
          title: xidachPlayCopy.titles.play,
          parts: playView({
            round: sheet.round,
            seconds,
            play: x.play,
            panel,
            onDraw: x.draw,
            onStand: x.stand,
          }),
        };
      case "result":
        return {
          title: xidachPlayCopy.titles.result,
          parts: revealView({
            round: sheet.round,
            seconds,
            button: x.button,
            timedOut: x.play.timedOut === sheet.round.id,
            onNext: x.press,
            onClose: x.close,
          }),
        };
      default:
        return {
          title: copy.titles.round,
          parts: loadingView({ failed: x.loadFailed, onRetry: x.retry }),
        };
    }
  };
  const shown = open ? view() : null;

  /* The quick lines (GAM-16). Their state lives here, so it outlasts the change between panel and dialog. */
  const [, setQuickTick] = useState(0);
  const [quickLines] = useState(() => createQuickLines(() => setQuickTick((n) => n + 1)));
  const quickRef = useRef(quick);
  quickRef.current = quick;
  const quickRound =
    sheet.kind === "waiting" || sheet.kind === "play" || sheet.kind === "result"
      ? sheet.round
      : null;
  const lastRound = useRef<string | null>(null);
  useEffect(() => {
    if (!quickRound?.id) return;
    if (lastRound.current !== null && lastRound.current !== quickRound.id) quickLines.clear();
    lastRound.current = quickRound.id;
  }, [quickRound?.id, quickLines]);
  const quickState = quickLines.state();
  const quickRow = quick !== null && quickRound !== null && !!shown?.parts.body;
  const warm = quickRow && !quickState.locked && !quick.busy && quick.warm !== null;
  useEffect(() => {
    if (warm) quickRef.current?.warm?.();
  }, [warm]);
  // Always the same shape, so the cards and the focus stay when the row comes or goes; no body (folded) stays none.
  const body = shown?.parts.body ? (
    <>
      {shown.parts.body}
      {quickRow && (
        <QuickLines
          state={quickState}
          challenge={quick.challenge}
          busy={quick.busy}
          place={x.asPanel ? "panel" : x.closeCancels ? "dialogCancels" : "dialog"}
          onPress={(line) => void quickLines.press(() => quickRef.current, quickRound.roomId, line)}
        />
      )}
    </>
  ) : null;

  /* The felt of the waiting, play and result sheets (GAM-16 *The look*). */
  const tone =
    sheet.kind === "waiting" || sheet.kind === "play" || sheet.kind === "result"
      ? feltTone(sheet.round)
      : null;
  const lastSeconds = sheet.kind === "play" && isLastSeconds(sheet.round, seconds);

  /** The one line at the top: the phase, or the viewer's turn and, folded in the panel, their points. */
  const heading = (title: string) => {
    if (sheet.kind !== "play") return title;
    if (turnOf(sheet.round) !== "act") {
      return sheet.round.status === "players"
        ? xidachPlayCopy.playersDrawing
        : xidachPlayCopy.bankerDrawing;
    }
    const cards = ownHand(sheet.round)?.cards ?? [];
    return (
      <span
        className={`font-bold uppercase ${x.asPanel && x.folded ? "text-body" : "text-subtitle"}`}
      >
        {copy.panel.yourTurn}
        {x.asPanel && x.folded && cards.length > 0 && (
          <>
            {" · "}
            <FoldedValue cards={cards} />
          </>
        )}
      </span>
    );
  };

  /** The dialog's header on the felt. The result has its tape; the others their line. */
  const chrome = (title: string, parts: XidachParts) =>
    tone
      ? {
          className: feltClass(tone),
          closeClassName: FELT_ICON,
          lead:
            sheet.kind === "result" ? (
              parts.lead
            ) : (
              // While waiting, the dialog's hidden title says the same words.
              <p
                aria-hidden={sheet.kind === "waiting" || undefined}
                className="text-body font-bold"
              >
                {heading(title)}
              </p>
            ),
          aside: sheet.kind === "play" && seconds !== null && (
            <TimerPill seconds={seconds} last={lastSeconds} />
          ),
          below: parts.header && <div className="px-6 pb-3 short:pb-2">{parts.header}</div>,
        }
      : undefined;

  return (
    <>
      {/* Outside the dialog, and always there, so a change is heard. */}
      <p aria-live="polite" className="sr-only">
        {x.missed ? xidachPlayCopy.notOpened[x.missed] : ""}
      </p>
      {/* The panel's changes are said from here: it may be folded, and it mounts with its text. */}
      <p aria-live="polite" className="sr-only">
        {x.asPanel ? said : ""}
      </p>
      <p aria-live="polite" className="sr-only">
        {x.asPanel ? news : ""}
      </p>
      <p aria-live="polite" data-xidach-arrival="" className="sr-only">
        {x.asPanel ? arrival : ""}
      </p>
      <p aria-live="polite" className="sr-only">
        {x.asPanel && sheet.kind === "ended" ? copy.ended[sheet.reason] : ""}
      </p>
      {chip && (
        // Above the place of the pet battle chip, so the two never overlap.
        <Button
          variant="pixel"
          data-xidach-chip=""
          onClick={chip.press}
          // With the lights off the panel would be hidden with the map, so a press would show nothing.
          className="fixed bottom-[calc(--spacing(50)+env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 md:bottom-20 lg:[body:has([data-map-top-right][data-covered])_&]:hidden"
        >
          <span>
            {chip.result ? (
              copy.chip.result
            ) : (
              <>
                {copy.chip.back} <span lang="vi">{copy.chip.game}</span>
                {seconds !== null && copy.chip.left(seconds)}
              </>
            )}
          </span>
        </Button>
      )}
      {shown &&
        x.asPanel &&
        panelIn &&
        createPortal(
          <XidachPanel
            ref={sectionRef}
            heading={heading(shown.title)}
            tone={tone}
            lead={shown.parts.lead}
            header={shown.parts.header}
            last={lastSeconds}
            // The open waiting view has its own line with the countdown.
            seconds={sheet.kind === "play" || x.folded ? seconds : null}
            folded={sheet.kind === "waiting" || sheet.kind === "play" ? x.folded : null}
            onFold={x.setFolded}
            onClose={x.close}
            closeCancels={x.closeCancels}
            onInside={(on) => (inside.current = on)}
            body={body}
            footer={shown.parts.footer}
          />,
          panelIn,
        )}
      {shown && !x.asPanel && (
        <LotteryDialog
          open
          title={shown.title}
          chrome={chrome(shown.title, shown.parts)}
          onClose={x.close}
          footer={shown.parts.footer}
          closeLabel={copy.close}
          fallbackFocus={XIDACH_FOCUS}
          // A stray tap beside a phone dialog must not cancel a round, or lose the hand or the result from view.
          scrimCloses={!["waiting", "play", "result"].includes(sheet.kind) && x.flow.busy === null}
          // No keys of our own: with a handler, the footer of a short screen scrolls with the body. In play and at the
          // result the footer stays, so the buttons and the countdown are both in view.
          onKeyDown={sheet.kind === "play" || sheet.kind === "result" ? undefined : () => {}}
        >
          {/* Focused by script only, so it draws no ring. */}
          <div ref={bodyRef} tabIndex={-1} className="flex flex-col gap-4 outline-none!">
            <p aria-live="polite" className="sr-only">
              {said}
            </p>
            <p aria-live="polite" className="sr-only">
              {news}
            </p>
            <p aria-live="polite" data-xidach-arrival="" className="sr-only">
              {arrival}
            </p>
            {body}
          </div>
        </LotteryDialog>
      )}
    </>
  );
}
