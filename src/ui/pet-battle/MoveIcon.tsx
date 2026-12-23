import { HAND_H, HAND_SHAPES, HAND_W } from "@/lib/pet-battle/hands";
import type { PetMove } from "@/lib/pet-battle/rules";

/** The hand of a move (rock, paper or scissors), always shown with its word (GAM-11). */
export function MoveIcon({ move, size = 20 }: { move: PetMove; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      data-hand={move}
      width={size}
      height={size}
      viewBox={`0 0 ${HAND_W} ${HAND_H}`}
      fill="currentColor"
      shapeRendering="crispEdges"
      className="shrink-0"
    >
      {HAND_SHAPES[move].map(([x, y, w, h]) => (
        <rect key={`${x}.${y}`} x={x} y={y} width={w} height={h} />
      ))}
    </svg>
  );
}
