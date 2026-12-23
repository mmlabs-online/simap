import type { FighterBattle } from "@/lib/pet-battle/view";
import { Button } from "../Button";
import { petBattleCopy } from "../copy/pet-battle";
import { FighterCard } from "./FighterCard";
import { PastRounds } from "./PastRounds";
import { otherSide, resultText } from "./round-text";
import type { ViewParts } from "./StakeViews";

/** The end of a match: how it went and the cookies won, lost or returned. The live region announces it. */
export function resultView(p: { battle: FighterBattle; onClose: () => void }): ViewParts {
  const { battle } = p;
  const { title, money } = resultText(battle);
  const opponent = battle[otherSide(battle.you)];
  return {
    body: (
      <>
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-subtitle text-text-primary">{title}</p>
          <p className="text-body text-text-primary">{money}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <FighterCard fighter={battle[battle.you]!} label={petBattleCopy.match.you} />
          {opponent && <FighterCard fighter={opponent} label={opponent.name} />}
        </div>
        <PastRounds battle={battle} rounds={battle.past} />
      </>
    ),
    footer: (
      <Button variant="pixel" onClick={p.onClose}>
        {petBattleCopy.sheet.done}
      </Button>
    ),
  };
}
