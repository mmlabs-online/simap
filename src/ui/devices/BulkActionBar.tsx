import { devicesCopy } from "../copy/devices";
import { Button } from "../Button";
import { Card } from "../Card";

const copy = devicesCopy.bulk;

/** Props only: the bulk action bar. Rendered only while something is selected. */
export function BulkActionBar({
  count,
  busy,
  onAssign,
  onTakeBack,
  onDelete,
  onExport,
  onClear,
}: {
  count: number;
  busy: boolean;
  onAssign: () => void;
  onTakeBack: () => void;
  onDelete: () => void;
  onExport: () => void;
  onClear: () => void;
}) {
  return (
    <Card className="flex flex-wrap items-center gap-2 p-3">
      <p role="status" className="text-label font-semibold text-text-primary">
        {copy.selected(count)}
      </p>
      <Button variant="tonal" size="sm" disabled={busy} onClick={onAssign}>
        {copy.assign}
      </Button>
      <Button variant="tonal" size="sm" disabled={busy} onClick={onTakeBack}>
        {copy.takeBack}
      </Button>
      <Button variant="tonal" size="sm" disabled={busy} onClick={onDelete}>
        {copy.delete}
      </Button>
      <Button variant="tonal" size="sm" disabled={busy} onClick={onExport}>
        {copy.exportSelected}
      </Button>
      <Button variant="text" size="sm" disabled={busy} onClick={onClear}>
        {copy.clear}
      </Button>
    </Card>
  );
}
