"use client";

import { useState } from "react";
import { devicesCopy } from "../copy/devices";
import { Button } from "../Button";
import { Card } from "../Card";
import { TABLE_CELL, TABLE_HEAD, TABLE_ROW } from "../table";
import type { BulkSummary } from "./bulk-result";

const copy = devicesCopy.bulk;
const RENDER_CAP = 200;

/** The result of a bulk action: how many were done and each skipped device with its reason. */
export function BulkResult({
  summary,
  headingRef,
  onDismiss,
}: {
  summary: BulkSummary;
  headingRef?: React.Ref<HTMLHeadingElement>;
  onDismiss: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? summary.skipped : summary.skipped.slice(0, RENDER_CAP);
  return (
    <div role={summary.tone === "alert" ? "alert" : "status"} className="mt-2">
      <Card className="flex flex-col items-start gap-2 p-3">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-label font-semibold text-text-primary outline-none"
        >
          {copy.done(summary.action, summary.done, summary.requested)}
        </h2>
        {summary.skipped.length > 0 && (
          <div className="w-full overflow-x-auto">
            <p className="text-label font-semibold text-text-primary">
              {copy.skippedHeading(summary.skipped.length)}
            </p>
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">{copy.skippedCaption}</caption>
              <thead>
                <tr className="border-b border-divider">
                  <th scope="col" className={TABLE_HEAD}>
                    {copy.columns.device}
                  </th>
                  <th scope="col" className={TABLE_HEAD}>
                    {copy.columns.inventoryNumber}
                  </th>
                  <th scope="col" className={TABLE_HEAD}>
                    {copy.columns.reason}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={TABLE_ROW}>
                    <td className={TABLE_CELL}>{r.name}</td>
                    <td className={TABLE_CELL}>{r.inventoryNumber}</td>
                    <td className={TABLE_CELL}>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!showAll && summary.skipped.length > RENDER_CAP && (
              <Button variant="tonal" size="sm" onClick={() => setShowAll(true)}>
                {copy.showAllSkipped(summary.skipped.length)}
              </Button>
            )}
          </div>
        )}
        <Button variant="text" size="sm" onClick={onDismiss}>
          {copy.dismiss}
        </Button>
      </Card>
    </div>
  );
}
