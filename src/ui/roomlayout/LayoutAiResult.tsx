import type { AiDialogState } from "@/lib/layout-editor/ai-dialog";
import { Button } from "../Button";
import { layoutAiCopy } from "../copy/layout-ai";

const copy = layoutAiCopy.result;
const NOTE = "text-label font-normal text-text-secondary";

/** The result step body. Every model string is a text node, never an attribute. */
export function LayoutAiResult({
  s,
  headingRef,
  onSelect,
}: {
  s: AiDialogState;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onSelect: (index: number) => void;
}) {
  const option = s.options[s.active];
  if (!option) return null;
  const n = option.notes;
  const total = s.options.length;
  return (
    <div className="flex flex-col gap-2">
      <h3 ref={headingRef} tabIndex={-1} className="text-body font-semibold text-text-primary">
        {copy.title}
      </h3>
      <p className="text-label text-text-primary">{option.summary}</p>
      {total > 1 && (
        <ul className="flex flex-wrap gap-2">
          {s.options.map((o, i) => (
            <li key={i}>
              <Button
                variant="tonal"
                size="sm"
                aria-pressed={i === s.active}
                onClick={() => onSelect(i)}
              >
                {copy.option(i + 1, total)}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ul className={`flex flex-col gap-1 ${NOTE}`}>
        {n.unplaced > 0 && <li>{copy.tray(n.unplaced)}</li>}
        {n.removed > 0 && <li>{copy.removed(n.removed)}</li>}
        {n.newSeats > 0 && <li>{copy.newSeats(n.newSeats)}</li>}
        {n.dropped > 0 && <li>{copy.dropped(n.dropped, n.droppedRefs.slice(0, 5))}</li>}
        {n.tooFewDesks && <li>{copy.tooFewDesks}</li>}
        {n.wallsMissing && <li>{copy.wallsMissing}</li>}
        {option.degraded && <li>{copy.degraded[option.degraded]}</li>}
      </ul>
      <p className={NOTE}>{copy.undoHint}</p>
    </div>
  );
}
