import { MAX_HP } from "@/lib/pet-battle/rules";
import { petBattleCopy } from "../copy/pet-battle";
import { Icon } from "../Icon";

const copy = petBattleCopy.match;

/** A pet's HP as filled and empty hearts with the number (GAM-11). */
export function Hearts({ hp, name }: { hp: number; name: string }) {
  return (
    <span
      role="img"
      aria-label={copy.hp(name, hp, MAX_HP)}
      className="inline-flex items-center gap-1 text-text-primary"
    >
      {Array.from({ length: MAX_HP }, (_, i) => (
        <Icon key={i} name="favorite" filled={i < hp} size={18} />
      ))}
      <span aria-hidden className="ml-1 text-caption">
        {copy.hpShort(hp, MAX_HP)}
      </span>
    </span>
  );
}
