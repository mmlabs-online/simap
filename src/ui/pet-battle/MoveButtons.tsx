import { BEATS, PET_MOVES, type PetMove } from "@/lib/pet-battle/rules";
import { petBattleCopy } from "../copy/pet-battle";
import { Icon } from "../Icon";
import { MoveIcon } from "./MoveIcon";

const copy = petBattleCopy.match;

const ACTIVATION_KEYS = ["Enter", " "];

/**
 * A choice is final, so a held Enter or Space must not choose as a round opens. The browser's own click (repeated for
 * Enter, on release for Space) is prevented and a key chooses at its first press only, as keys 1 to 3 do. A click from a
 * mouse, touch or a screen reader is unaffected.
 */
function onActivationKey(e: React.KeyboardEvent, choose: () => void) {
  if (!ACTIVATION_KEYS.includes(e.key)) return;
  e.preventDefault();
  if (!e.repeat) choose();
}

/** The three moves. Unavailable ones are `aria-disabled`, so a focused button keeps focus and keys 1 to 3 work on. */
export function MoveButtons(p: {
  chosen: PetMove | null;
  available: boolean;
  onChoose: (move: PetMove) => void;
}) {
  return (
    <div role="group" aria-label={copy.movesLabel} className="grid grid-cols-3 gap-2">
      {PET_MOVES.map((move, i) => {
        const chosen = p.chosen === move;
        const off = !p.available || p.chosen !== null;
        const choose = () => {
          if (!off) p.onChoose(move);
        };
        return (
          <button
            key={move}
            type="button"
            data-move={move}
            aria-disabled={off}
            aria-pressed={chosen}
            aria-keyshortcuts={String(i + 1)}
            onClick={choose}
            onKeyDown={(e) => onActivationKey(e, choose)}
            // Firefox clicks on the release of Space unless that is prevented too.
            onKeyUp={(e) => {
              if (ACTIVATION_KEYS.includes(e.key)) e.preventDefault();
            }}
            className={`relative flex min-h-control min-w-0 flex-col items-center gap-1 rounded-lg border-2 bg-surface px-1 py-2 text-text-primary ${
              chosen ? "border-pixel-primary" : "border-border"
            } ${off ? "cursor-default" : "cursor-pointer"} ${off && !chosen ? "opacity-50" : ""}`}
          >
            <MoveIcon move={move} size={28} />
            <span className="text-label">
              <span aria-hidden className="mr-1 rounded border border-border px-1 text-caption">
                {i + 1}
              </span>
              {petBattleCopy.moves[move]}
            </span>
            <span className="text-center text-caption text-text-secondary">
              {copy.beats(petBattleCopy.moves[BEATS[move].move])}
            </span>
            <span className="text-caption text-text-secondary">
              {copy.damage(BEATS[move].damage)}
            </span>
            {chosen && (
              <>
                <Icon name="check" size={16} className="absolute top-1 right-1" />
                <span className="text-caption whitespace-nowrap">{copy.yourChoice}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
