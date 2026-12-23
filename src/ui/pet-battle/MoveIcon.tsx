import type { IconName } from "@/lib/icons";
import type { PetMove } from "@/lib/pet-battle/rules";
import { Icon } from "../Icon";

const ICONS: Record<PetMove, IconName> = { attack: "swords", guard: "shield", special: "bolt" };

/** The icon of a move, always shown with its word (GAM-11). */
export function MoveIcon({ move, size = 20 }: { move: PetMove; size?: number }) {
  return <Icon name={ICONS[move]} size={size} />;
}
