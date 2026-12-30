import { evaluateHand } from "@/lib/xidach/rules";
import { actionsFor, ownHand, turnOf, type ActionReason } from "@/lib/xidach/sheet";
import type { RoundView } from "@/lib/xidach/view";
import { Button } from "../Button";
import { xidachPlayCopy, xidachRefusalText } from "../copy/xidach";
import type { XidachParts } from "./Felt";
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
  /** In the panel; folded it shows only Draw and Stand. The shell has the phase and the countdown. */
  panel?: "open" | "folded";
  onDraw: (cardCount: number) => void;
  onStand: () => void;
}): XidachParts {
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

  // Points read as a large number over the word; a hand name stays on one line.
  const named = cards.length > 0 && evaluateHand(cards).kind !== "points";

  return {
    header: folded ? null : (
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
        <OwnHand cards={cards} />
        {cards.length > 0 && (
          <p
            className={
              named
                ? "text-title font-bold"
                : "w-min text-center text-label font-semibold first-line:text-display first-line:font-bold"
            }
          >
            <HandValueText cards={cards} />
          </p>
        )}
      </div>
    ),
    body: folded ? null : (
      <>
        {auto}
        <ul aria-label={copy.others} className="flex flex-wrap gap-1">
          {others.map((h) => (
            <li
              key={h.key}
              className="max-w-full min-w-0 rounded-lg bg-ink-tint px-2 py-1 text-label break-words text-text-primary"
            >
              <span className="font-semibold">
                {h.name}
                {h.isBanker && ` ${copy.banker}`}
              </span>{" "}
              {copy.cardCount(h.cardCount)}
              {banker && h.bet !== undefined && ` · ${copy.bet(h.bet)}`}
            </li>
          ))}
        </ul>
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
        {/* A failure takes the room of the reason on a short screen; the reason stays linked. */}
        {actions ? (
          <>
            {reason && (
              <p
                id={REASON_ID}
                className={
                  folded
                    ? "sr-only"
                    : `text-label text-text-secondary ${failure ? "short:sr-only" : ""}`
                }
              >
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
