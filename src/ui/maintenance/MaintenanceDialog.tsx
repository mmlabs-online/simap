import { maintenanceCopy } from "../copy/maintenance";
import { EntityFormDialog } from "../EntityFormDialog";

/** Confirm before turning maintenance on (SHL-08). Turning off needs no confirmation. */
export function MaintenanceDialog(p: {
  open: boolean;
  error: string | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  if (!p.open) return null;
  const c = maintenanceCopy.confirm;
  return (
    <EntityFormDialog
      open
      title={c.title}
      submitLabel={c.submit}
      submitting={p.submitting}
      submittingLabel={c.submitting}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onSubmit();
      }}
    >
      <p className="text-label text-text-primary">{c.body}</p>
    </EntityFormDialog>
  );
}
