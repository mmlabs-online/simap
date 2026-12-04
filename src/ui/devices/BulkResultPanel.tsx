import { Card } from "../Card";
import { Button } from "../Button";
import { devicesCopy } from "../copy/devices";
import { TABLE_CELL, TABLE_HEAD, TABLE_ROW } from "../table";
import type { BulkResultView } from "./bulk-result";

const copy = devicesCopy.bulk;

/** The last bulk result: headline and each skipped device with its reason. Pure. */
export function BulkResultPanel({
  view,
  headingRef,
  onDismiss,
}: {
  view: BulkResultView;
  headingRef?: React.Ref<HTMLHeadingElement>;
  onDismiss: () => void;
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-label font-semibold text-text-primary outline-none"
          >
            {copy.resultHeading}
          </h2>
          <p
            role="status"
            className={`text-label font-semibold ${view.tone === "error" ? "text-danger" : "text-text-primary"}`}
          >
            {view.headline}
          </p>
          {view.skipped.length > 0 && (
            <p className="text-label font-normal text-text-secondary">
              {copy.skippedHeading(view.skipped.length)}
            </p>
          )}
        </div>
        <Button variant="tonal" size="sm" onClick={onDismiss}>
          {copy.dismiss}
        </Button>
      </div>
      {view.skipped.length > 0 && (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full border-collapse">
            <caption className="sr-only">{copy.skippedCaption}</caption>
            <thead>
              <tr className="border-b border-divider">
                <th scope="col" className={TABLE_HEAD}>
                  {copy.headers.name}
                </th>
                <th scope="col" className={TABLE_HEAD}>
                  {copy.headers.inventoryNumber}
                </th>
                <th scope="col" className={TABLE_HEAD}>
                  {copy.headers.reason}
                </th>
              </tr>
            </thead>
            <tbody>
              {view.skipped.map((r) => (
                <tr key={r.id} className={TABLE_ROW}>
                  <td className={TABLE_CELL}>{r.name}</td>
                  <td className={TABLE_CELL}>{r.inventoryNumber}</td>
                  <td className={TABLE_CELL}>{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
