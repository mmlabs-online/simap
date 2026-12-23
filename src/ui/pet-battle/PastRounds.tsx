import type { Side } from "@/lib/pet-battle/rules";
import type { FighterBattle, PastRound } from "@/lib/pet-battle/view";
import { petBattleCopy } from "../copy/pet-battle";
import { MoveIcon } from "./MoveIcon";
import { moveName, opponentName, otherSide, outcomeLine } from "./round-text";

const copy = petBattleCopy.match;

/** The moves of resolved rounds, newest first. Only this list scrolls when a sheet runs out of room. */
export function PastRounds({ battle, rounds }: { battle: FighterBattle; rounds: PastRound[] }) {
  if (rounds.length === 0) return null;
  const move = (round: PastRound, side: Side, name: string) => (
    <span className="inline-flex items-center gap-1">
      {round.moves[side] && <MoveIcon move={round.moves[side]} size={14} />}
      {copy.moveOf(name, moveName(round, side))}
    </span>
  );
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-caption text-text-secondary">{copy.history}</h3>
      <ul tabIndex={0} className="flex max-h-28 flex-col gap-2 overflow-y-auto">
        {[...rounds].reverse().map((r) => (
          <li key={r.no} className="flex flex-col text-caption text-text-secondary">
            <span className="flex flex-wrap items-center gap-x-2 text-text-primary">
              <span>{copy.roundNo(r.no)}</span>
              {move(r, battle.you, copy.you)}
              {move(r, otherSide(battle.you), opponentName(battle))}
            </span>
            <span>{outcomeLine(battle, r)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
