import { HOLD_MULTIPLIER, MAX_PLAYERS } from "@/lib/xidach/rules";
import type { RoundView } from "@/lib/xidach/view";
import { Button } from "../Button";
import { xidachRefusalText, xidachSheetCopy } from "../copy/xidach";
import type { BattleFailure } from "../pet-battle/battle-api";
import type { XidachParts } from "./Felt";
import type { FlowState } from "./round-flow";
import { Alert } from "./sheet-parts";

const copy = xidachSheetCopy.waiting;

/** A round before the deal: the banker sees every bet and deals or cancels; a player sees their own bet only. */
export function waitingView(p: {
  round: RoundView;
  /** The seconds left of the betting time; null while unknown. */
  seconds: number | null;
  busy: FlowState["busy"];
  failure: BattleFailure | null;
  /** Closing the sheet now cancels the round. */
  closeCancels: boolean;
  /** In the panel; folded it shows only a failure and what closing does. */
  panel?: "open" | "folded";
  onDeal: () => void;
  onCancel: () => void;
}): XidachParts {
  const { round, seconds } = p;
  const banker = round.you === "banker";
  const count = round.players.length;
  // Only the own bet is sent to a player.
  const own = banker ? undefined : round.players.find((h) => h.bet !== undefined);
  const others = round.players.filter((h) => h !== own);
  const timer = seconds !== null && (
    <p role="timer" className="text-label font-semibold">
      {count > 0 ? copy.dealingIn(seconds) : copy.closingIn(seconds)}
    </p>
  );
  const alert = (
    <Alert text={p.failure && xidachRefusalText(p.failure, { name: round.players.at(-1)?.name })} />
  );
  const closing = !banker
    ? copy.betStays
    : !p.closeCancels
      ? copy.goesOn
      : p.panel
        ? copy.closingOrLeaving
        : copy.closingCancels;
  const closingLine = <p className="text-caption text-text-secondary">{closing}</p>;
  if (p.panel === "folded") {
    return {
      body: null,
      footer: (
        <>
          {alert}
          {closingLine}
        </>
      ),
    };
  }
  const list = (items: React.ReactNode) => (
    <ul className="flex flex-wrap gap-1 text-label break-words text-text-primary">{items}</ul>
  );
  const chip = "max-w-full min-w-0 rounded-lg bg-ink-tint px-2 py-1";

  if (!banker) {
    return {
      header: (
        <div className="flex flex-col gap-1">
          {own?.bet !== undefined && (
            <p className="text-subtitle">{copy.yourBet(own.bet, HOLD_MULTIPLIER * own.bet)}</p>
          )}
          {timer}
        </div>
      ),
      body: (
        <>
          <p className="text-body text-text-secondary">{copy.others(round.banker.name)}</p>
          {others.length > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="text-label text-text-secondary">{copy.otherPlayers}</h3>
              {list(
                others.map((h) => (
                  <li key={h.seat} className={chip}>
                    {h.name}
                  </li>
                )),
              )}
            </div>
          )}
        </>
      ),
      footer: (
        <>
          {alert}
          {closingLine}
        </>
      ),
    };
  }

  const dealOff = count === 0 || p.busy !== null;
  return {
    header: (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-4 text-label">
          <h3 className="font-semibold">{copy.players(count, MAX_PLAYERS)}</h3>
          {round.banker.bank !== undefined && <p>{copy.bankHeld(round.banker.bank)}</p>}
        </div>
        {timer}
      </div>
    ),
    body: (
      <>
        {count === 0 ? (
          <p className="text-body text-text-primary">{copy.nobody}</p>
        ) : (
          list(
            round.players.map((h) => (
              <li key={h.seat} className={chip}>
                {copy.playerBet(h.name, h.bet ?? 0)}
              </li>
            )),
          )
        )}
      </>
    ),
    footer: (
      <>
        {alert}
        {count === 0 && (
          <p
            id="xidach-deal-reason"
            className={`text-caption text-text-secondary ${p.failure ? "short:sr-only" : ""}`}
          >
            {copy.needsBet}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {count === 0 && (
            <Button
              variant="tonal"
              aria-disabled={p.busy === "cancel"}
              onClick={() => {
                if (p.busy !== "cancel") p.onCancel();
              }}
            >
              {p.busy === "cancel" ? copy.cancelling : copy.cancel}
            </Button>
          )}
          <Button
            variant="pixel"
            aria-disabled={dealOff}
            aria-describedby={count === 0 ? "xidach-deal-reason" : undefined}
            onClick={() => {
              if (!dealOff) p.onDeal();
            }}
            className={dealOff ? "opacity-50" : ""}
          >
            {p.busy === "deal" ? copy.dealing : copy.deal}
          </Button>
        </div>
        {closingLine}
      </>
    ),
  };
}
