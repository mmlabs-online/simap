import type { BattlePhase } from "@/lib/pet-battle/phase";
import { MAX_ROUNDS, type PetMove, type Side } from "@/lib/pet-battle/rules";
import type { FighterBattle, PastRound } from "@/lib/pet-battle/view";
import { Button } from "../Button";
import { petBattleCopy } from "../copy/pet-battle";
import { FighterCard } from "./FighterCard";
import { MoveButtons } from "./MoveButtons";
import { MoveIcon } from "./MoveIcon";
import { PastRounds } from "./PastRounds";
import type { PlayState } from "./play-flow";
import { moveName, opponentName, otherSide, outcomeLine } from "./round-text";
import type { ViewParts } from "./StakeViews";

const copy = petBattleCopy.match;

/** Whole seconds until a server instant, rounded up. */
export const secondsLeft = (iso: string, serverMs: number): number =>
  Math.max(0, Math.ceil((Date.parse(iso) - serverMs) / 1000));

/** The line under the fighters: the round, the countdown and the pot. The countdown is not a live region. */
function status(battle: FighterBattle, phase: BattlePhase, serverMs: number) {
  const revealed = phase.kind === "reveal" ? phase.round.no : null;
  const no = revealed ?? battle.round?.no ?? Math.max(1, battle.past.length);
  const time =
    phase.kind === "ready"
      ? copy.startsIn(secondsLeft(phase.round.opensAt, serverMs))
      : phase.kind === "choose"
        ? copy.left(secondsLeft(phase.round.deadlineAt, serverMs))
        : phase.kind === "reveal"
          ? phase.final || !battle.round
            ? null
            : copy.nextIn(secondsLeft(battle.round.opensAt, serverMs))
          : copy.resolving;
  return (
    <div className="flex flex-col items-center">
      <p className="text-label text-text-primary">{copy.round(no, MAX_ROUNDS)}</p>
      <p role="timer" className="min-h-6 text-subtitle text-text-primary">
        {time}
      </p>
      <p className="text-caption text-text-secondary">{copy.pot(battle.pot)}</p>
    </div>
  );
}

/** Both moves of the round just resolved, as still icons and words. */
function reveal(battle: FighterBattle, round: PastRound) {
  const tile = (side: Side, name: string) => {
    const move = round.moves[side];
    return (
      <div className="flex min-w-0 flex-col items-center gap-1 rounded-lg border border-border p-2">
        <p className="max-w-full truncate text-caption text-text-secondary">{name}</p>
        {move && <MoveIcon move={move} size={32} />}
        <p className="text-subtitle text-text-primary">{moveName(round, side)}</p>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-2 text-center" data-reveal={round.no}>
      <div className="grid grid-cols-2 gap-2">
        {tile(battle.you, copy.you)}
        {tile(otherSide(battle.you), opponentName(battle))}
      </div>
      <p className="text-body text-text-primary">{outcomeLine(battle, round)}</p>
    </div>
  );
}

/** Every running phase of a match, and the reveal of the round that ended it. */
export function matchView(p: {
  battle: FighterBattle;
  phase: BattlePhase;
  serverMs: number;
  play: PlayState;
  onChoose: (move: PetMove) => void;
  onAskGiveUp: () => void;
  onKeepFighting: () => void;
  onGiveUp: () => void;
}): ViewParts {
  const { battle, phase, play } = p;
  const opponent = battle[otherSide(battle.you)];
  const running = battle.status === "running";
  const no = battle.round?.no;
  const pick = play.pick?.matchId === battle.id && play.pick.round === no ? play.pick.move : null;
  const chosen = running ? (battle.yourMove ?? pick) : null;
  const note = play.note?.matchId === battle.id ? play.note : null;
  // A note belongs to its round: it goes when the next one opens.
  // The server's own record of the move outweighs a note about not sending it.
  const recorded = phase.kind === "reveal" ? phase.round.moves[battle.you] : chosen;
  const noteShown =
    note &&
    note.round === (phase.kind === "reveal" ? phase.round.no : no) &&
    !(note.kind !== "failed" && recorded);
  const noteLine = noteShown ? (
    <p role="alert" className="text-label text-danger">
      {note.kind === "late"
        ? copy.late
        : note.kind === "unsent"
          ? copy.moveUnsent
          : copy.moveFailed}
    </p>
  ) : null;
  const giveUp = play.giveUp?.matchId === battle.id ? play.giveUp.step : null;
  const name = opponentName(battle);
  const revealed = phase.kind === "reveal" ? phase.round : null;

  const body = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <FighterCard fighter={battle[battle.you]!} label={copy.you} state={null} />
        {opponent && (
          <FighterCard
            fighter={opponent}
            label={opponent.name}
            state={
              phase.kind === "choose" ? (battle.opponentReady ? copy.ready : copy.choosing) : null
            }
          />
        )}
      </div>
      {status(battle, phase, p.serverMs)}
      {revealed && reveal(battle, revealed)}
      <PastRounds battle={battle} rounds={battle.past.filter((r) => r.no !== revealed?.no)} />
    </>
  );
  // The round that ended the match has no controls, only the reason its choice did not count.
  if (!running) return { body, footer: noteLine ?? undefined };

  return {
    body,
    footer: (
      <>
        {noteLine}
        <MoveButtons chosen={chosen} available={phase.kind === "choose"} onChoose={p.onChoose} />
        {giveUp === null ? (
          <Button
            variant="text"
            data-give-up=""
            onClick={p.onAskGiveUp}
            className="mt-2 self-center"
          >
            {copy.giveUp}
          </Button>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            <p className="text-caption text-text-primary">
              {copy.giveUpQuestion(name, battle.stake)}
            </p>
            {giveUp === "failed" && (
              <p role="alert" className="text-caption text-danger">
                {copy.giveUpFailed}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="danger" aria-disabled={giveUp === "sending"} onClick={p.onGiveUp}>
                {giveUp === "sending" ? copy.givingUp : copy.giveUpYes}
              </Button>
              <Button variant="tonal" data-keep-fighting="" onClick={p.onKeepFighting}>
                {copy.giveUpNo}
              </Button>
            </div>
          </div>
        )}
      </>
    ),
  };
}
