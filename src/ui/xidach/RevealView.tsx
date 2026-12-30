import { outcomeOf, type Outcome } from "@/lib/xidach/look";
import { evaluateHand, type Result } from "@/lib/xidach/rules";
import { moneyOf, ownHand } from "@/lib/xidach/sheet";
import type { RoundView } from "@/lib/xidach/view";
import { Button } from "../Button";
import { CookieIcon } from "../CookieIcon";
import { xidachPlayCopy, xidachResultTitle, xidachSheetCopy } from "../copy/xidach";
import { ResultMark, Tape, type XidachParts } from "./Felt";
import { OwnHand, SmallHand } from "./HandRow";
import { HandValueText } from "./PlayView";
import { HandName } from "./sheet-parts";

const copy = xidachPlayCopy;

const AMOUNT: Record<Outcome, string> = {
  win: "text-amount-win",
  lose: "text-amount-lost",
  tie: "text-on-action",
  even: "text-on-action",
};
const WORD: Record<Result, string> = {
  win: "text-success",
  lose: "text-danger",
  tie: "text-text-secondary",
};

/** The reveal (GAM-16): the viewer's result and cookies on the felt, then every other hand with its result. */
export function revealView(p: {
  round: RoundView;
  /** The seconds until the table is free; null while unknown. */
  seconds: number | null;
  /** The table button the viewer has now. */
  button: "open" | "join" | null;
  /** The server played this member's hand before their press arrived. */
  timedOut: boolean;
  onNext: () => void;
  onClose: () => void;
}): XidachParts {
  const { round } = p;
  const banker = round.you === "banker";
  const own = ownHand(round);
  const money = moneyOf(round);
  const outcome = outcomeOf(round);
  const bankerKind = round.banker.cards ? evaluateHand(round.banker.cards).kind : null;
  const nobodyDrew = bankerKind === "xi_bang" || bankerKind === "xi_dach" ? bankerKind : null;
  const others = [
    ...(banker
      ? []
      : [
          {
            ...round.banker,
            key: "banker",
            isBanker: true,
            result: undefined,
            amount: undefined,
            bet: undefined,
          },
        ]),
    ...round.players
      .filter((h) => h !== own)
      .map((h) => ({ ...h, key: String(h.seat), isBanker: false })),
  ];

  return {
    // The left pad balances X, so the tape sits in the middle.
    lead: outcome && (
      <div className="flex w-full justify-center pt-1 pl-8">
        <Tape outcome={outcome} />
      </div>
    ),
    header: (
      <div className="flex flex-col items-center gap-1 pt-2 text-center short:gap-0 short:pt-1">
        {/* Takes the focus, so a repeated Enter cannot press a button. */}
        <h3
          data-xidach-first=""
          tabIndex={-1}
          className={`outline-none! ${outcome ? "sr-only" : "text-title"}`}
        >
          {xidachResultTitle(round)}
        </h3>
        {own?.cards && (
          <div className="flex flex-wrap items-center justify-center gap-x-4">
            <OwnHand cards={own.cards} compact />
            {money && outcome && (
              <p
                aria-hidden="true"
                data-xidach-amount=""
                className={`flex shrink-0 items-center gap-1 text-title font-bold whitespace-nowrap tabular-nums ${AMOUNT[outcome]}`}
              >
                {copy.signed(money.net)}
                <CookieIcon size={2} />
              </p>
            )}
          </div>
        )}
        {/* One line where it fits, so more of the hands show. */}
        <div className="flex flex-wrap items-baseline justify-center gap-x-2">
          {own?.cards && (
            <p className="text-label font-semibold">
              <HandValueText cards={own.cards} />
              {banker && ` ${copy.banker}`}
            </p>
          )}
          {money && money.returned > 0 && (
            <p className="text-label short:text-caption">{copy.returned(money.returned)}</p>
          )}
        </div>
      </div>
    ),
    body: (
      <>
        {nobodyDrew && !banker && (
          <p className="text-label text-text-primary">
            {copy.nobodyDrew.before(round.banker.name)}
            <HandName hand={nobodyDrew} />
            {copy.nobodyDrew.after}
          </p>
        )}
        {p.timedOut && <p className="text-label text-text-secondary">{copy.handTimedOut}</p>}
        <ul aria-label={copy.others} className="flex flex-col">
          {others.map((h) => (
            <li key={h.key} className="flex flex-col border-b border-border py-1">
              <div className="flex items-start justify-between gap-2">
                <p className="flex min-w-0 flex-wrap gap-x-1 text-label text-text-primary">
                  <span className="min-w-0 font-semibold break-words">{h.name}</span>
                  {h.isBanker && (
                    <span className="shrink-0 text-text-secondary">{copy.banker}</span>
                  )}
                </p>
                {h.result && (
                  <p
                    className={`flex shrink-0 items-center gap-1 text-label font-semibold whitespace-nowrap ${WORD[h.result]}`}
                  >
                    <ResultMark result={h.result} />
                    <span>{copy.results[h.result]}</span>
                    {banker && h.amount !== undefined && (
                      <span className="tabular-nums">{copy.signed(h.amount)}</span>
                    )}
                  </p>
                )}
              </div>
              {h.cards && (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-label text-text-primary">
                    <HandValueText cards={h.cards} />
                    {banker && h.bet !== undefined && ` · ${copy.bet(h.bet)}`}
                  </p>
                  <SmallHand cards={h.cards} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </>
    ),
    footer: (
      // One row where it fits, so more of the hands show.
      <div className="flex flex-wrap items-center gap-2">
        {/* Keeps its line when the time is up, so nothing moves; the next button then takes that place. */}
        {(!p.button || (p.seconds !== null && p.seconds > 0)) && (
          <p
            role="timer"
            className={`text-label text-text-secondary ${p.seconds !== null && p.seconds > 0 ? "" : "invisible"}`}
          >
            {copy.tableFree(p.seconds ?? 0)}
          </p>
        )}
        {/* Close stays at the end; the button that comes later takes a place where nothing was. */}
        <div className="flex flex-wrap justify-end gap-2 ml-auto">
          {p.button && (
            <Button variant="pixel" onClick={p.onNext}>
              {p.button === "open" ? copy.newRound : xidachSheetCopy.tableButton.join}
            </Button>
          )}
          <Button variant="tonal" onClick={p.onClose}>
            {xidachSheetCopy.close}
          </Button>
        </div>
      </div>
    ),
  };
}
