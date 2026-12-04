import { Card } from "../Card";
import { Button } from "../Button";
import { devicesCopy } from "../copy/devices";

const copy = devicesCopy.bulk;

/** The Admin's bulk action bar (DEV-14). Pure; renders nothing when no device is selected. */
export function BulkActionBar({
  count,
  truncated,
  busy,
  onTakeBack,
  onDelete,
  onExport,
  onClear,
}: {
  count: number;
  truncated: boolean;
  busy: boolean;
  onTakeBack: () => void;
  onDelete: () => void;
  onExport: () => void;
  onClear: () => void;
}) {
  if (count === 0) return null;
  return (
    <Card className="flex flex-col gap-2 p-3">
      <div role="region" aria-label={copy.barLabel} className="flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="mr-2 text-label font-semibold text-text-primary">
          {copy.selected(count)}
        </p>
        <Button variant="tonal" size="sm" disabled={busy} onClick={onTakeBack}>
          {copy.takeBack}
        </Button>
        <Button variant="danger" size="sm" disabled={busy} onClick={onDelete}>
          {copy.delete}
        </Button>
        <Button variant="tonal" size="sm" disabled={busy} onClick={onExport}>
          {copy.export}
        </Button>
        <Button variant="text" size="sm" disabled={busy} onClick={onClear}>
          {copy.clear}
        </Button>
      </div>
      {truncated && (
        <p className="text-label font-normal text-text-secondary">{copy.truncatedHint}</p>
      )}
    </Card>
  );
}
