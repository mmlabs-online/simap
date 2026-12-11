import type { PointsHistoryItem } from "@/lib/points/history";
import { pointsCopy } from "../copy/points";
import { DialogTextarea } from "../EntityFormDialog";
import { REASON_MAX, reasonLength } from "./grant-form";
import { entryLabel, formatPointsDate } from "./history-format";
import { signedCookies } from "../copy/cookies";

/** The reverse step of the member points dialog: what is reversed and the required reason. Pure. */
export function ReverseRowPanel({
  memberName,
  item,
  reason,
  onReason,
  hintId,
}: {
  memberName: string;
  item: PointsHistoryItem;
  reason: string;
  onReason: (v: string) => void;
  hintId: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="break-words text-label font-semibold text-text-primary">
        {entryLabel(item)} · {formatPointsDate(item.date)} · {signedCookies(item.amount)}
      </p>
      <p className="text-label text-text-primary">
        {pointsCopy.reverse.confirm(memberName, item.amount)}
      </p>
      <p className="text-label text-text-secondary">{pointsCopy.reverse.belowZero}</p>
      <DialogTextarea
        label={pointsCopy.reverse.reasonLabel}
        rows={3}
        required
        value={reason}
        aria-describedby={hintId}
        onChange={(e) => onReason(e.target.value)}
      />
      <div className="flex items-start justify-between gap-3 text-label text-text-secondary">
        <p id={hintId}>{pointsCopy.reverse.reasonHint}</p>
        <span aria-hidden="true" className="shrink-0 tabular-nums">
          {pointsCopy.grant.counter(reasonLength(reason), REASON_MAX)}
        </span>
      </div>
    </div>
  );
}
