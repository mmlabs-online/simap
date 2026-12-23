/** The words about one resolved round and one finished match, from the fighter's side. Pure. */
import { roundResult } from "@/lib/pet-battle/phase";
import type { Side } from "@/lib/pet-battle/rules";
import type { FighterBattle, PastRound } from "@/lib/pet-battle/view";
import { petBattleCopy } from "../copy/pet-battle";

const copy = petBattleCopy.match;

export const otherSide = (side: Side): Side => (side === "challenger" ? "opponent" : "challenger");

export const opponentName = (b: FighterBattle): string =>
  b[otherSide(b.you)]?.name ?? petBattleCopy.sheet.titles.match;

export const moveName = (round: PastRound, side: Side): string => {
  const move = round.moves[side];
  return move ? petBattleCopy.moves[move] : copy.noMove;
};

/** Who was hit, for how much, and who missed. */
export function outcomeLine(b: FighterBattle, round: PastRound): string {
  const { damage, missed } = roundResult(round);
  const you = b.you;
  const them = otherSide(you);
  const name = opponentName(b);
  if (missed[you] && missed[them]) return copy.outcome.nobody;
  if (missed[you]) return copy.outcome.youMissed(damage[you]);
  if (missed[them]) return copy.outcome.theyMissed(name, damage[them]);
  if (damage[you] > 0) return copy.outcome.youHit(damage[you]);
  if (damage[them] > 0) return copy.outcome.theyHit(name, damage[them]);
  return copy.outcome.same(moveName(round, you));
}

/** How a finished match ended, and what it did to the cookies. */
export function resultText(b: FighterBattle): { title: string; money: string } {
  const words = petBattleCopy.result;
  const { outcome, winner } = b.result!;
  if (winner === null) {
    return { title: outcome === "draw" ? words.draw : words.void, money: words.returned(b.stake) };
  }
  const forfeit = outcome === "forfeit";
  return winner === b.you
    ? {
        title: forfeit ? words.wonByForfeit(opponentName(b)) : words.won,
        money: words.takePot(b.pot),
      }
    : { title: forfeit ? words.lostByForfeit : words.lost, money: words.loseStake(b.stake) };
}
