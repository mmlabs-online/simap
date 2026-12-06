import { Button } from "../Button";
import { Card } from "../Card";
import { devicesCopy } from "../copy/devices";
import { portalCopy } from "../copy/portal";

const copy = portalCopy.devices.bulk;

/** Props only: the bulk bar of My devices. Rendered only while something is selected. */
export function MyBulkBar({
  count,
  busy,
  onReturn,
  onTransfer,
  onPlace,
  onClear,
}: {
  count: number;
  busy: boolean;
  onReturn: () => void;
  onTransfer: () => void;
  onPlace: () => void;
  onClear: () => void;
}) {
  if (count === 0) return null;
  return (
    <Card className="flex flex-wrap items-center gap-2 p-3">
      <p role="status" className="text-label font-semibold text-text-primary">
        {devicesCopy.bulk.selected(count)}
      </p>
      <Button variant="tonal" size="sm" disabled={busy} onClick={onReturn}>
        {copy.returnAction}
      </Button>
      <Button variant="tonal" size="sm" disabled={busy} onClick={onTransfer}>
        {copy.transferAction}
      </Button>
      <Button variant="tonal" size="sm" disabled={busy} onClick={onPlace}>
        {copy.placeAction}
      </Button>
      <Button variant="text" size="sm" disabled={busy} onClick={onClear}>
        {devicesCopy.bulk.clear}
      </Button>
    </Card>
  );
}
