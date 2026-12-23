import type { BattleFighter } from "@/lib/pet-battle/view";
import { Hearts } from "./Hearts";
import { PetFigure } from "./PetFigure";

/** One side of a match: the pet, the name, HP and, for the opponent, "Choosing" or "Ready" (never the move). */
export function FighterCard(p: { fighter: BattleFighter; label: string; state?: string | null }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 text-center">
      <PetFigure petKey={p.fighter.pet.key} name={p.fighter.pet.name} />
      <p className="max-w-full truncate text-label text-text-primary">{p.label}</p>
      <Hearts hp={p.fighter.hp} name={p.label} />
      {p.state !== undefined && (
        // The line keeps its height while there is nothing to say.
        <p className="min-h-5 text-caption text-text-secondary">{p.state}</p>
      )}
    </div>
  );
}
