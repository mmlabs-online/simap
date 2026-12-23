import Link from "next/link";
import { parseStake, stakeIssue, type EndedReason } from "@/lib/pet-battle/sheet";
import type { BattleView, FighterBattle, MyBattleState } from "@/lib/pet-battle/view";
import { Button } from "../Button";
import { battleRefusalText, petBattleCopy } from "../copy/pet-battle";
import type { BattleFailure } from "./battle-api";
import { PetFigure } from "./PetFigure";

/*
 * The content of the pet battle sheets (GAM-09) as dialog parts: one dialog stays mounted across them, with the body
 * scrolling and the footer in view.
 */

export type ViewParts = { body: React.ReactNode; footer?: React.ReactNode };

const copy = petBattleCopy.sheet;
const FORM_ID = "pet-battle-stake";

function Pet({ pet, caption }: { pet: { key: string; name: string }; caption: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <PetFigure petKey={pet.key} name={pet.name} />
      <p className="max-w-full text-label break-words text-text-primary">{caption}</p>
    </div>
  );
}

function Money({ me }: { me: MyBattleState }) {
  return (
    <div className="flex flex-col text-caption text-text-secondary">
      {me.balance !== null && <p>{copy.balance(me.balance)}</p>}
      <p>{copy.left(me.dailyLeft)}</p>
    </div>
  );
}

function Alert({ failure }: { failure: BattleFailure | null }) {
  if (!failure) return null;
  return (
    <p role="alert" className="text-label text-danger">
      {battleRefusalText(failure)}
    </p>
  );
}

function OpenIt({ openIt }: { openIt: (() => void) | null }) {
  return openIt ? (
    <Button variant="tonal" onClick={openIt}>
      {copy.openIt}
    </Button>
  ) : null;
}

type Common = {
  me: MyBattleState;
  busy: boolean;
  failure: BattleFailure | null;
  openIt: (() => void) | null;
};

/** Open a challenge: the pet, the balance, what is left today and the stake. */
export function openView(
  p: Common & {
    stake: string;
    onStake: (text: string) => void;
    onSubmit: (stake: number) => void;
  },
): ViewParts {
  const { me } = p;
  const issue = !me.enabled
    ? { code: me.balance === null ? "points_off" : "battles_off" }
    : stakeIssue({ ...me, text: p.stake });
  const disabled = issue !== null || p.busy;
  const reason = !issue
    ? null
    : issue.code === "invalid"
      ? copy.invalidStake
      : battleRefusalText(issue);
  const value = parseStake(p.stake);
  const submit = () => {
    if (!disabled && value !== null) p.onSubmit(value);
  };
  const step = (by: number) => p.onStake(String(Math.max(1, (value ?? 1 - by) + by)));
  const stepper = (sign: string, label: string, by: number) => (
    <Button variant="tonal" aria-label={label} onClick={() => step(by)} className="min-w-control">
      {sign}
    </Button>
  );
  return {
    body: (
      <>
        {me.pet && <Pet pet={me.pet} caption={copy.yourPet(me.pet.name)} />}
        <Money me={me} />
        <form
          id={FORM_ID}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-1"
        >
          <label htmlFor="pet-battle-stake-input" className="text-label text-text-primary">
            {copy.stake}
          </label>
          <div className="flex items-center justify-center gap-2">
            {stepper(copy.lowerSign, copy.lower, -1)}
            <input
              id="pet-battle-stake-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={p.stake}
              onChange={(e) => p.onStake(e.target.value)}
              aria-describedby={reason ? "pet-battle-stake-reason" : undefined}
              className="min-h-control w-24 rounded-lg border border-border bg-surface px-3 text-center text-body text-text-primary focus-visible:outline-2 focus-visible:outline-focus"
            />
            {stepper(copy.raiseSign, copy.raise, 1)}
          </div>
        </form>
      </>
    ),
    footer: (
      <>
        <p className="text-caption text-text-secondary">{copy.fun}</p>
        {reason && (
          <p id="pet-battle-stake-reason" className="text-caption text-text-secondary">
            {reason}
          </p>
        )}
        <Alert failure={p.failure} />
        <OpenIt openIt={p.openIt} />
        <Button
          type="submit"
          form={FORM_ID}
          variant="pixel"
          aria-disabled={disabled}
          className={disabled ? "opacity-50" : ""}
        >
          {p.busy ? copy.challenging : copy.challenge}
        </Button>
      </>
    ),
  };
}

/** Accept another member's challenge: the same stake, confirmed. */
export function acceptView(
  p: Common & { battle: BattleView; onSubmit: () => void; onClose: () => void },
): ViewParts {
  const { me, battle } = p;
  const { challenger } = battle;
  // The stake comes from the server's answer about the challenge; it is a number while the challenge is open.
  const stake = battle.stake ?? 0;
  const issue = !me.enabled
    ? { code: me.balance === null ? "points_off" : "battles_off" }
    : stakeIssue({ ...me, text: String(stake) });
  const disabled = issue !== null || p.busy;
  return {
    body: (
      <>
        <p className="text-body text-text-primary">
          {copy.challenger(challenger.name, challenger.pet.name)}
        </p>
        <div className="grid grid-cols-2 gap-3 text-center">
          <Pet pet={challenger.pet} caption={challenger.name} />
          {me.pet && <Pet pet={me.pet} caption={copy.yourPet(me.pet.name)} />}
        </div>
        <p className="text-subtitle text-text-primary">{copy.confirm(stake)}</p>
        <Money me={me} />
      </>
    ),
    footer: (
      <>
        <p className="text-caption text-text-secondary">{copy.fun}</p>
        {issue && !p.failure && (
          <p id="pet-battle-accept-reason" className="text-caption text-text-secondary">
            {battleRefusalText(issue)}
          </p>
        )}
        <Alert failure={p.failure} />
        <OpenIt openIt={p.openIt} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="tonal" onClick={p.onClose}>
            {copy.notNow}
          </Button>
          <Button
            variant="pixel"
            aria-disabled={disabled}
            aria-describedby={issue && !p.failure ? "pet-battle-accept-reason" : undefined}
            onClick={() => {
              if (!disabled) p.onSubmit();
            }}
            className={disabled ? "opacity-50" : ""}
          >
            {p.busy ? copy.accepting : copy.stakeAndBattle}
          </Button>
        </div>
      </>
    ),
  };
}

/** A member with no pet equipped: a link to the picker (POR-06), and no confirm. */
export function noPetView(): ViewParts {
  return {
    body: (
      <>
        <p className="text-body text-text-primary">{copy.noPet}</p>
        <Link
          href="/portal"
          className="inline-flex min-h-control items-center self-start text-label text-workspace-primary underline"
        >
          {copy.choosePet}
        </Link>
      </>
    ),
  };
}

/** `left`: the time to expiry ("01:45"), null once it has passed. */
export function waitingView(p: {
  battle: FighterBattle;
  left: string | null;
  onCancel: () => void;
}): ViewParts {
  const { pet } = p.battle.challenger;
  return {
    body: (
      <>
        <Pet pet={pet} caption={copy.yourPet(pet.name)} />
        <p className="text-body text-text-primary">{copy.yourStake(p.battle.stake)}</p>
        <p role="timer" className="text-subtitle text-text-primary">
          {p.left === null ? copy.expiring : copy.expires(p.left)}
        </p>
        <p className="text-caption text-text-secondary">{copy.cancelNote}</p>
      </>
    ),
    footer: (
      <Button variant="tonal" onClick={p.onCancel}>
        {copy.cancel}
      </Button>
    ),
  };
}

const done = (onClose: () => void) => (
  <Button variant="pixel" onClick={onClose}>
    {copy.done}
  </Button>
);

export function endedView(p: { reason: EndedReason; onClose: () => void }): ViewParts {
  return {
    body: (
      <p role="status" className="text-body text-text-primary">
        {copy.ended[p.reason]}
      </p>
    ),
    footer: done(p.onClose),
  };
}

/** Both fighters after acceptance, until the match sheet exists (SIM-265.1). */
export function startedView(p: { onClose: () => void }): ViewParts {
  return {
    body: (
      <p role="status" className="text-body text-text-primary">
        {copy.started}
      </p>
    ),
    footer: done(p.onClose),
  };
}

export function loadingView(p: { failed: boolean; onRetry: () => void }): ViewParts {
  return {
    body: p.failed ? (
      <>
        <p role="alert" className="text-label text-danger">
          {copy.loadFailed}
        </p>
        <Button variant="tonal" onClick={p.onRetry} className="self-start">
          {copy.retry}
        </Button>
      </>
    ) : (
      <p role="status" className="text-body text-text-secondary">
        {copy.loading}
      </p>
    ),
  };
}
