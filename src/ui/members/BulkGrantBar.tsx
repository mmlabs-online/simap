import type { MemberDto } from "@/lib/members/types";
import { Button } from "../Button";
import { membersCopy } from "../copy/members";
import { pointsCopy } from "../copy/points";

/** Admin-only bulk grant control (PTS-15). The Members view renders nothing of it without this prop. */
export type BulkControl = {
  /** `error`: the recipient count could not be read; the bar shows `errorText` and Retry, no checkboxes. */
  status: "ready" | "error";
  errorText: string | null;
  header: "none" | "some" | "all";
  tickedCount: number;
  hiddenCount: number;
  /** Active members "Select all" would reach. */
  recipients: number;
  atCap: boolean;
  isTicked: (m: MemberDto) => boolean;
  isSelectable: (m: MemberDto) => boolean;
  isSelf: (m: MemberDto) => boolean;
  onToggle: (m: MemberDto) => void;
  onToggleLoaded: () => void;
  onGiveSelected: () => void;
  onGiveAll: () => void;
  onRetry: () => void;
};

/** The selection bar: count, "Give cookies (N)" with at least one tick, and Select all. Pure. */
export function BulkGrantBar({ bulk }: { bulk: BulkControl }) {
  if (bulk.status === "error") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-label font-semibold text-danger">
          {bulk.errorText}
        </p>
        <Button variant="tonal" size="sm" onClick={bulk.onRetry}>
          {membersCopy.retry}
        </Button>
      </div>
    );
  }
  const n = bulk.tickedCount;
  return (
    <div
      role="region"
      aria-label={pointsCopy.bulk.region}
      className="flex flex-wrap items-center gap-3"
    >
      <p aria-live="polite" className="text-label text-text-secondary empty:hidden">
        {n >= 1 && pointsCopy.bulk.selected(n)}
        {n >= 1 && bulk.hiddenCount > 0 && ` (${pointsCopy.bulk.hiddenByFilter(bulk.hiddenCount)})`}
        {bulk.atCap && ` ${pointsCopy.bulk.capHint}`}
      </p>
      {n >= 1 && <Button onClick={bulk.onGiveSelected}>{pointsCopy.bulk.giveSelected(n)}</Button>}
      <Button variant="tonal" disabled={bulk.recipients === 0} onClick={bulk.onGiveAll}>
        {pointsCopy.bulk.giveAll(bulk.recipients)}
      </Button>
    </div>
  );
}
