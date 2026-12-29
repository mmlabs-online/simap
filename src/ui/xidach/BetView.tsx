import { parseStake } from "@/lib/pet-battle/sheet";
import { HOLD_MULTIPLIER, MAX_PLAYERS } from "@/lib/xidach/rules";
import { betIssue } from "@/lib/xidach/sheet";
import type { RoundView } from "@/lib/xidach/view";
import { Button } from "../Button";
import { xidachBetIssueText, xidachRefusalText, xidachSheetCopy } from "../copy/xidach";
import { cookieNumber } from "../copy/cookies";
import type { BattleFailure } from "../pet-battle/battle-api";
import type { ViewParts } from "../pet-battle/StakeViews";
import { Alert, FunLine, HandName, NumberField } from "./sheet-parts";

const copy = xidachSheetCopy;
const FORM_ID = "xidach-bet";

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-secondary">{term}</dt>
      <dd className="min-w-0 text-right break-words text-text-primary">{children}</dd>
    </div>
  );
}

/** Join a round: the banker, the range, what the bank still covers and the most the player can lose. */
export function betView(p: {
  balance: number | null;
  round: RoundView;
  value: string;
  onValue: (text: string) => void;
  onSubmit: (bet: number) => void;
  busy: boolean;
  /** A lost answer: the field holds what was sent and it is sent again. */
  locked: boolean;
  failure: BattleFailure | null;
  openIt: (() => void) | null;
  /** The seconds left to bet; null while unknown. */
  seconds: number | null;
  /** Another sheet's request is in flight. */
  blocked?: boolean;
}): ViewParts {
  const { round } = p;
  const refused = p.failure?.code === "bank_limit" ? p.failure.cap : undefined;
  // The room read and a `bank_limit` refusal may each be the newer one: the lower figure.
  const cap =
    refused === undefined ? round.betCap : Math.min(refused, round.betCap ?? Number.MAX_VALUE);
  const bet = parseStake(p.value);
  const closed =
    !p.locked && round.players.length >= MAX_PLAYERS
      ? copy.bet.full
      : !p.locked && cap === 0
        ? copy.bet.bankUsedUp
        : null;
  const issue = p.locked
    ? null
    : betIssue({
        text: p.value,
        minBet: round.minBet,
        maxBet: round.maxBet,
        cap,
        balance: p.balance,
      });
  const disabled = issue !== null || p.busy || p.blocked === true;
  const error = issue && xidachBetIssueText(issue, round.minBet, round.maxBet);
  const refusal =
    p.failure &&
    xidachRefusalText(p.failure, {
      need: bet === null ? undefined : HOLD_MULTIPLIER * bet,
      held: p.locked,
    });
  const submit = () => {
    if (!disabled && bet !== null) p.onSubmit(bet);
  };
  const describedBy = [bet !== null && "xidach-lose", issue && "xidach-bet-input-error"]
    .filter(Boolean)
    .join(" ");

  return {
    body: (
      <>
        <dl className="flex flex-col gap-1 text-body">
          <Row term={copy.bet.banker}>{round.banker.name}</Row>
          <Row term={copy.bet.range}>{copy.bet.rangeValue(round.minBet, round.maxBet)}</Row>
          <Row term={copy.bet.covered}>
            <span className="whitespace-nowrap">
              {cap === undefined ? copy.bet.coveredUnknown : cookieNumber(cap)}
            </span>
          </Row>
        </dl>
        <div className="flex flex-wrap justify-between gap-x-3 text-caption text-text-secondary">
          {p.balance !== null && <p>{copy.balance(p.balance)}</p>}
          {p.seconds !== null && <p role="timer">{copy.timeLeft(p.seconds)}</p>}
        </div>
        {closed ? (
          <p role="status" className="text-subtitle text-text-primary">
            {closed}
          </p>
        ) : (
          <>
            <form
              id={FORM_ID}
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <NumberField
                id="xidach-bet-input"
                label={copy.bet.label}
                value={p.value}
                onChange={p.onValue}
                error={error}
                readOnly={p.locked || p.busy}
                first
              />
            </form>
            <div className="flex flex-col gap-1 text-caption text-text-secondary">
              {bet !== null && <p>{copy.bet.twice(bet)}</p>}
              {bet !== null && (
                <p>
                  <HandName hand="ngu_linh" />
                  {copy.bet.comma}
                  <HandName hand="xi_dach" />
                  {copy.bet.and}
                  <HandName hand="xi_bang" />
                  {copy.bet.double(HOLD_MULTIPLIER * bet)}
                </p>
              )}
              <p>{copy.bet.final}</p>
            </div>
          </>
        )}
      </>
    ),
    footer: (
      <>
        {!closed && bet !== null && (
          <p id="xidach-lose" className="text-subtitle text-text-primary">
            {copy.canLose(HOLD_MULTIPLIER * bet)}
          </p>
        )}
        <FunLine />
        {/* The field already says the same. */}
        <Alert text={refusal === error ? null : refusal} />
        {p.openIt && (
          <Button variant="tonal" onClick={p.openIt}>
            {copy.goToRound}
          </Button>
        )}
        {!closed && (
          <Button
            type="submit"
            form={FORM_ID}
            variant="pixel"
            aria-disabled={disabled}
            aria-describedby={describedBy || undefined}
            className={disabled ? "opacity-50" : ""}
          >
            {p.busy ? copy.bet.submitting : p.locked ? copy.retry : copy.bet.submit(bet)}
          </Button>
        )}
      </>
    ),
  };
}
