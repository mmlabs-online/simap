import { evaluateHand } from "@/lib/xidach/rules";
import { actionsFor, ownHand, turnOf, type ActionReason } from "@/lib/xidach/sheet";
import type { RoundView } from "@/lib/xidach/view";
import { Button } from "../Button";
import { xidachPlayCopy, xidachRefusalText } from "../copy/xidach";
import type { ViewParts } from "../pet-battle/StakeViews";
import { OwnHand } from "./HandRow";
import type { PlayState } from "./round-play";
import { Alert, HandName } from "./sheet-parts";

const copy = xidachPlayCopy;
const REASON_ID = "xidach-play-reason";

function reasonText(reason: ActionReason) {
  switch (reason) {
    case "under_16":
      return copy.underSixteen;
    case "five_cards":
      return (
        <>
          <HandName hand="ngu_linh" />
          {copy.fiveCards}
        </>
      );
    case "quac":
      return (
        <>
          <HandName hand="quac" />
          {copy.over}
        </>
      );
    default:
      return (
        <>
          <HandName hand={reason} />
          {copy.nothingToDraw}
        </>
      );
  }
}

/** A held Enter or Space presses once. */
export function dropHeldKey(e: { key: string; repeat: boolean; preventDefault: () => void }) {
  if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
}

/** The hand's name, or its points. */
export function HandValueText({ cards }: { cards: Parameters<typeof evaluateHand>[0] }) {
  const { kind, total } = evaluateHand(cards);
  return kind === "points" ? <>{copy.points(total)}</> : <HandName hand={kind} />;
}

/**
 * A round being played (GAM-16): the phase and its countdown, everyone else's number of cards, the own hand and, while
 * the viewer acts, Draw and Stand. Nothing of another hand is drawn here, whatever the answer holds.
 */
export function playView(p: {
  round: RoundView;
  /** The seconds left of the phase; null while unknown. */
  seconds: number | null;
  play: PlayState;
  /** In the panel, whose header has the phase and the countdown; folded it shows only Draw and Stand. */
  panel?: "open" | "folded";
  onDraw: (cardCount: number) => void;
  onStand: () => void;
}): ViewParts {
  const { round, seconds, play } = p;
  const turn = turnOf(round);
  const banker = round.you === "banker";
  const own = ownHand(round);
  const cards = own?.cards ?? [];
  const others = [
    ...(banker ? [] : [{ ...round.banker, key: "banker", isBanker: true, bet: undefined }]),
    ...round.players
      .filter((h) => h !== own)
      .map((h) => ({ ...h, key: String(h.seat), isBanker: false })),
  ];

  const busy = play.busy?.roundId === round.id ? play.busy.kind : null;
  const failed = play.failure;
  const failure =
    failed?.roundId === round.id && failed.status === round.status && failed.cards === cards.length
      ? failed.failure
      : null;
  const actions = turn === "act" && cards.length > 0 ? actionsFor(cards) : null;
  const timeUp = actions !== null && seconds === 0;
  const drawOff = !actions?.draw || timeUp || play.busy !== null;
  const standOff = !actions?.stand || timeUp || play.busy !== null;
  const reason = timeUp ? copy.timeUp : actions?.reason ? reasonText(actions.reason) : null;

  const folded = p.panel === "folded";
  const auto = (turn === "act" || turn === "banker_later") && (
    <p className="text-caption text-text-secondary tight:hidden">{copy.auto}</p>
  );

  return {
    body: folded ? null : (
      <>
        {p.panel ? (
          auto
        ) : (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-subtitle text-text-primary">
                {round.status === "players" ? copy.playersDrawing : copy.bankerDrawing}
              </p>
              {seconds !== null && (
                <p role="timer" className="text-subtitle text-text-primary tabular-nums">
                  {copy.timeLeft(seconds)}
                </p>
              )}
            </div>
            {auto}
          </div>
        )}
        <ul
          aria-label={copy.others}
          // The viewport says nothing about the panel's width: two columns there, one when it is very narrow.
          className={`grid gap-2 tight:order-1 ${p.panel ? "grid-cols-[repeat(auto-fill,minmax(--spacing(32),1fr))]" : "grid-cols-2 sm:grid-cols-3"}`}
        >
          {others.map((h) => (
            <li key={h.key} className="min-w-0 rounded-lg border border-border px-2 py-1">
              <p className="flex gap-1 text-label text-text-primary">
                <span className="truncate" title={h.name}>
                  {h.name}
                </span>
                {h.isBanker && <span className="shrink-0 text-text-secondary">{copy.banker}</span>}
              </p>
              <p className="text-caption text-text-secondary">
                {copy.cardCount(h.cardCount)}
                {banker && h.bet !== undefined && ` · ${copy.bet(h.bet)}`}
              </p>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2 tight:gap-1">
          <h3 className="text-label text-text-secondary tight:sr-only">{copy.yourCards}</h3>
          <div className="flex flex-col gap-2 tight:flex-row tight:flex-wrap tight:items-center tight:gap-3">
            <OwnHand cards={cards} />
            {cards.length > 0 && (
              <p className="text-title text-text-primary">
                <HandValueText cards={cards} />
              </p>
            )}
          </div>
        </div>
      </>
    ),
    footer: (
      <>
        {play.timedOut === round.id && (
          <p role="status" className="text-label text-text-primary">
            {copy.handTimedOut}
          </p>
        )}
        <Alert
          text={
            failure === "unconfirmed" ? copy.notConfirmed : failure && xidachRefusalText(failure)
          }
        />
        {actions ? (
          <>
            {reason && (
              <p id={REASON_ID} className={folded ? "sr-only" : "text-label text-text-secondary"}>
                {reason}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {/* `aria-disabled`, never `disabled`: the focus stays on the button. */}
              <Button
                variant="pixel"
                data-xidach-first={actions.draw ? "" : undefined}
                aria-disabled={drawOff}
                aria-describedby={reason ? REASON_ID : undefined}
                onKeyDown={dropHeldKey}
                onClick={() => {
                  if (!drawOff) p.onDraw(cards.length);
                }}
                className={drawOff ? "opacity-50" : ""}
              >
                {busy === "draw" ? copy.drawing : copy.draw}
              </Button>
              <Button
                variant="pixel"
                data-xidach-first={actions.draw ? undefined : ""}
                aria-disabled={standOff}
                aria-describedby={reason ? REASON_ID : undefined}
                onKeyDown={dropHeldKey}
                onClick={() => {
                  if (!standOff) p.onStand();
                }}
                className={standOff ? "opacity-50" : ""}
              >
                {busy === "stand" ? copy.standing : copy.stand}
              </Button>
            </div>
          </>
        ) : folded ? null : (
          <p className="text-body text-text-primary">
            {turn === "stood"
              ? copy.stood
              : turn === "banker_later"
                ? copy.bankerLater
                : copy.drawingNow(round.banker.name)}
          </p>
        )}
      </>
    ),
  };
}
