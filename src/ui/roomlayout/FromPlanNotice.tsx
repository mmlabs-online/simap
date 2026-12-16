import { Button } from "../Button";
import { layoutAiCopy } from "../copy/layout-ai";

/** Shown in the editor of a room made from a floor plan while no layout was generated. */
export function FromPlanNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2"
    >
      <p className="text-label text-text-primary">{layoutAiCopy.fromPlan.notice}</p>
      <Button variant="tonal" size="sm" onClick={onRetry}>
        {layoutAiCopy.fromPlan.retry}
      </Button>
    </div>
  );
}
