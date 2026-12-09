import { Button } from "../Button";
import { Card } from "../Card";
import { missionsCopy } from "../copy/missions";
import { TABLE_CELL, TABLE_HEAD, TABLE_ROW } from "../table";
import type { DecideSummary } from "./missions-state";

const copy = missionsCopy.result;

/** The result of a bulk decision: how many were done and each skipped claim with its reason. Pure. */
export function DecideResult({
  summary,
  headingRef,
  onDismiss,
}: {
  summary: DecideSummary;
  headingRef?: React.Ref<HTMLHeadingElement>;
  onDismiss: () => void;
}) {
  return (
    <div role={summary.tone === "alert" ? "alert" : "status"}>
      <Card className="flex flex-col items-start gap-2 p-3">
        <h4
          ref={headingRef}
          tabIndex={-1}
          className="text-label font-semibold text-text-primary outline-none"
        >
          {summary.heading}
        </h4>
        {summary.skipped.length > 0 && (
          <div className="w-full overflow-x-auto">
            <p className="text-label font-semibold text-text-primary">
              {copy.skippedHeading(summary.skipped.length)}
            </p>
            <p className="text-caption text-text-secondary">{copy.skippedNote}</p>
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">{copy.caption}</caption>
              <thead>
                <tr className="border-b border-divider">
                  <th scope="col" className={TABLE_HEAD}>
                    {copy.member}
                  </th>
                  <th scope="col" className={TABLE_HEAD}>
                    {copy.reason}
                  </th>
                </tr>
              </thead>
              <tbody>
                {summary.skipped.map((r) => (
                  <tr key={r.id} className={TABLE_ROW}>
                    <td className={`${TABLE_CELL} break-words`}>{r.name}</td>
                    <td className={TABLE_CELL}>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Button variant="text" size="sm" onClick={onDismiss}>
          {copy.dismiss}
        </Button>
      </Card>
    </div>
  );
}
