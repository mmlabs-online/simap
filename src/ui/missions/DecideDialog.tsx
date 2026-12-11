import { useId } from "react";
import { missionsCopy } from "../copy/missions";
import { DialogTextarea, EntityFormDialog } from "../EntityFormDialog";

const NOTE_MAX = 200;
const copy = missionsCopy.decide;

export type DecideDialogProps = {
  decision: "approve" | "reject";
  count: number;
  /** The summary line, with the total points for an approval. */
  summary: string;
  /** The Manager's budget line; null for an Admin or while unknown. */
  budget: string | null;
  /** The total is more than the points left. */
  overBudget: boolean;
  note: string;
  noteError: string | null;
  submitting: boolean;
  error: string | null;
  onNote: (value: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

/** One dialog for both decisions: the summary, the optional note and the budget. Pure. */
export function DecideDialog(p: DecideDialogProps) {
  const approve = p.decision === "approve";
  const errId = useId();
  return (
    <EntityFormDialog
      open
      title={approve ? copy.approveTitle(p.count) : copy.rejectTitle(p.count)}
      submitLabel={approve ? copy.approveSubmit : copy.rejectSubmit}
      submittingLabel={copy.submitting}
      submitting={p.submitting}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={p.onSubmit}
    >
      <p className="break-words text-body text-text-primary">{p.summary}</p>
      {p.budget !== null && <p className="text-label text-text-secondary">{p.budget}</p>}
      {p.overBudget && <p className="text-label text-danger">{copy.budgetShort}</p>}
      <DialogTextarea
        label={copy.noteLabel}
        rows={3}
        value={p.note}
        aria-invalid={p.noteError ? true : undefined}
        aria-describedby={p.noteError ? errId : undefined}
        onChange={(e) => p.onNote(e.target.value)}
      />
      <div className="flex items-start justify-between gap-3 text-label text-text-secondary">
        {p.noteError ? (
          <p id={errId} className="text-danger">
            {p.noteError}
          </p>
        ) : (
          <p>{copy.noteHint}</p>
        )}
        <span aria-hidden="true" className="ml-auto shrink-0 tabular-nums">
          {copy.counter([...p.note].length, NOTE_MAX)}
        </span>
      </div>
    </EntityFormDialog>
  );
}
