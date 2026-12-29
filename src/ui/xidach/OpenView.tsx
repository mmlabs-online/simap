import { parseStake } from "@/lib/pet-battle/sheet";
import { openIssue, type OpenFields } from "@/lib/xidach/sheet";
import { HOLD_MULTIPLIER, MAX_PLAYERS } from "@/lib/xidach/rules";
import { Button } from "../Button";
import { xidachOpenIssueText, xidachRefusalText, xidachSheetCopy } from "../copy/xidach";
import type { BattleFailure } from "../pet-battle/battle-api";
import type { ViewParts } from "../pet-battle/StakeViews";
import { Alert, FunLine, NumberField } from "./sheet-parts";

const copy = xidachSheetCopy;
const FORM_ID = "xidach-open";

/** Open a round as banker: the range, the bank and the most the banker can lose. */
export function openView(p: {
  balance: number | null;
  fields: OpenFields;
  onField: (field: keyof OpenFields, text: string) => void;
  onSubmit: (terms: { minBet: number; maxBet: number; bank: number }) => void;
  busy: boolean;
  /** A lost answer: the fields hold what was sent and it is sent again. */
  locked: boolean;
  failure: BattleFailure | null;
  openIt: (() => void) | null;
  /** Another sheet's request is in flight. */
  blocked?: boolean;
  /** Shows the caller's last finished round, when there is one. */
  onLast?: (() => void) | null;
}): ViewParts {
  const minBet = parseStake(p.fields.minBet);
  const maxBet = parseStake(p.fields.maxBet);
  const bank = parseStake(p.fields.bank);
  const issue = p.locked ? null : openIssue({ ...p.fields, balance: p.balance });
  const disabled = issue !== null || p.busy || p.blocked === true;
  const errorOf = (field: keyof OpenFields) =>
    issue?.field === field ? xidachOpenIssueText(issue) : null;
  const least = maxBet === null ? null : HOLD_MULTIPLIER * maxBet;
  // At most six can bet, however large the bank.
  const covered =
    least !== null && bank !== null ? Math.min(MAX_PLAYERS, Math.floor(bank / least)) : 0;
  const hint =
    least === null
      ? null
      : [covered > 0 && copy.open.covers(covered, maxBet!), copy.open.atLeast(least)]
          .filter(Boolean)
          .join(" ");
  // At most six players, each paid at most twice the highest bet. Nothing to say while the bank is out of reach.
  const atRisk =
    bank === null || maxBet === null || issue?.code === "not_enough_points"
      ? null
      : Math.min(bank, MAX_PLAYERS * HOLD_MULTIPLIER * maxBet);
  const submit = () => {
    if (disabled || minBet === null || maxBet === null || bank === null) return;
    p.onSubmit({ minBet, maxBet, bank });
  };
  const field = (name: keyof OpenFields, label: string, extra: { hint?: string | null } = {}) => (
    <NumberField
      id={`xidach-${name}`}
      label={label}
      value={p.fields[name]}
      onChange={(text) => p.onField(name, text)}
      error={errorOf(name)}
      readOnly={p.locked || p.busy}
      first={name === "minBet"}
      {...extra}
    />
  );
  const describedBy = [atRisk !== null && "xidach-lose", issue && `xidach-${issue.field}-error`]
    .filter(Boolean)
    .join(" ");
  return {
    body: (
      <>
        {p.balance !== null && (
          <p className="text-body text-text-secondary">{copy.balance(p.balance)}</p>
        )}
        {/* Not over an open that is unconfirmed: leaving this way would drop it without looking for its round. */}
        {p.onLast && !p.busy && !p.locked && !p.blocked && (
          <Button variant="text" onClick={p.onLast} className="self-start">
            {copy.open.seeLast}
          </Button>
        )}
        <form
          id={FORM_ID}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="grid grid-cols-2 items-start gap-3">
            {field("minBet", copy.open.lowest)}
            {field("maxBet", copy.open.highest)}
          </div>
          {field("bank", copy.open.bank, { hint })}
        </form>
        <p className="text-caption text-text-secondary">{copy.open.heldNote}</p>
      </>
    ),
    footer: (
      <>
        {atRisk !== null && (
          <p id="xidach-lose" className="text-subtitle text-text-primary">
            {copy.canLose(atRisk)}
          </p>
        )}
        <FunLine />
        <Alert
          text={
            p.failure && xidachRefusalText(p.failure, { need: bank ?? undefined, held: p.locked })
          }
        />
        {p.openIt && (
          <Button variant="tonal" onClick={p.openIt}>
            {copy.goToRound}
          </Button>
        )}
        <Button
          type="submit"
          form={FORM_ID}
          variant="pixel"
          aria-disabled={disabled}
          aria-describedby={describedBy || undefined}
          className={disabled ? "opacity-50" : ""}
        >
          {p.busy ? copy.open.submitting : p.locked ? copy.retry : copy.open.submit}
        </Button>
      </>
    ),
  };
}
