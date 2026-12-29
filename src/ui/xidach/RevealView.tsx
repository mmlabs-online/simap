import { evaluateHand } from "@/lib/xidach/rules";
import { moneyOf, ownHand } from "@/lib/xidach/sheet";
import type { RoundView } from "@/lib/xidach/view";
import { Button } from "../Button";
import { xidachPlayCopy, xidachResultTitle, xidachSheetCopy } from "../copy/xidach";
import type { ViewParts } from "../pet-battle/StakeViews";
import { OwnHand, SmallHand } from "./HandRow";
import { HandValueText } from "./PlayView";
import { HandName } from "./sheet-parts";

const copy = xidachPlayCopy;

/** The reveal (GAM-16): the viewer's cookies first, then every hand with each result by name. */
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
}): ViewParts {
  const { round } = p;
  const banker = round.you === "banker";
  const own = ownHand(round);
  const ownResult = !banker ? round.players.find((h) => h === own)?.result : undefined;
  const money = moneyOf(round);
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
    body: (
      <>
        <div className="flex flex-col gap-1">
          {/* Takes the focus, so a repeated Enter cannot press a button. */}
          <h3
            data-xidach-first=""
            tabIndex={-1}
            className="text-title text-text-primary outline-none!"
          >
            {xidachResultTitle(round)}
          </h3>
          {money && money.returned > 0 && (
            <p className="text-body text-text-secondary">{copy.returned(money.returned)}</p>
          )}
          {nobodyDrew && !banker && (
            <p className="text-label text-text-primary">
              {copy.nobodyDrew.before(round.banker.name)}
              <HandName hand={nobodyDrew} />
              {copy.nobodyDrew.after}
            </p>
          )}
          {p.timedOut && <p className="text-label text-text-secondary">{copy.handTimedOut}</p>}
        </div>
        {own?.cards && (
          <div className="flex flex-col gap-1 tight:flex-row tight:flex-wrap tight:items-center tight:gap-3">
            <OwnHand cards={own.cards} />
            <p className="text-subtitle text-text-primary">
              <HandValueText cards={own.cards} />
              {ownResult && ` · ${copy.results[ownResult]}`}
            </p>
          </div>
        )}
        <ul aria-label={copy.others} className="flex flex-col">
          {others.map((h) => (
            <li
              key={h.key}
              className="flex items-center justify-between gap-3 border-t border-border py-1"
            >
              <div className="min-w-0">
                <p className="flex gap-1 text-label text-text-primary">
                  <span className="truncate" title={h.name}>
                    {h.name}
                  </span>
                  {h.isBanker && (
                    <span className="shrink-0 text-text-secondary">{copy.banker}</span>
                  )}
                  {banker && h.bet !== undefined && (
                    <span className="shrink-0 text-text-secondary">· {copy.bet(h.bet)}</span>
                  )}
                </p>
                {h.cards && (
                  <p className="text-body text-text-primary">
                    <HandValueText cards={h.cards} />
                    {h.result && ` · ${copy.results[h.result]}`}
                    {banker && h.amount !== undefined && ` · ${copy.signed(h.amount)}`}
                  </p>
                )}
              </div>
              {h.cards && <SmallHand cards={h.cards} />}
            </li>
          ))}
        </ul>
      </>
    ),
    footer: (
      // One row on a very short screen, so more of the hands show.
      <div className="flex flex-col gap-2 tight:flex-row tight:items-center">
        {/* Keeps its line when the time is up, so nothing below or above it moves. */}
        <p
          role="timer"
          className={`text-label text-text-secondary ${p.seconds !== null && p.seconds > 0 ? "" : "invisible"}`}
        >
          {copy.tableFree(p.seconds ?? 0)}
        </p>
        {/* Close stays at the end; the button that comes later takes a place where nothing was. */}
        <div className="flex flex-wrap justify-end gap-2 tight:ml-auto">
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
