import { devicesCopy } from "../copy/devices";
import { EntityFormDialog } from "../EntityFormDialog";
import type { BulkKind } from "./bulk-result";

const copy = devicesCopy.bulk.confirm;

/** Props only: the confirmation text of a bulk Take back or Delete. */
export function BulkConfirmBody({ kind, count }: { kind: BulkKind; count: number }) {
  return (
    <div className="flex flex-col gap-1 text-label text-text-primary">
      <p>{copy[kind].body(count)}</p>
    </div>
  );
}

/** Confirm a bulk Take back or Delete. Mounted by the page while `kind` is set. */
export function BulkConfirmDialog({
  kind,
  count,
  submitting,
  error,
  onClose,
  onConfirm,
}: {
  kind: BulkKind | null;
  count: number;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!kind) return null;
  return (
    <EntityFormDialog
      open
      title={copy[kind].title}
      submitLabel={copy[kind].submit(count)}
      submitting={submitting}
      dismissible={!submitting}
      error={error}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm();
      }}
    >
      <BulkConfirmBody kind={kind} count={count} />
    </EntityFormDialog>
  );
}
