import type { PointsBalanceDto } from "@/lib/points/history";
import { pointsCopy } from "../copy/points";
import { Card } from "../Card";
import { formatMonth, formatPoints } from "./history-format";

/** Spend balance, earned this month and the PTS-05 line. No rank and no cross-org total here (P4). */
export function PointsCard({ balance, title }: { balance: PointsBalanceDto; title?: string }) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      {title && <h2 className="text-subtitle text-text-primary">{title}</h2>}
      <dl className="m-0 flex flex-wrap gap-x-8 gap-y-3">
        <div>
          <dt className="text-label text-text-secondary">{pointsCopy.tab.spendLabel}</dt>
          <dd className="m-0 text-title tabular-nums text-text-primary">
            {formatPoints(balance.spend)}
          </dd>
        </div>
        <div>
          <dt className="text-label text-text-secondary">{pointsCopy.tab.earnedMonthLabel}</dt>
          <dd className="m-0 text-title tabular-nums text-text-primary">
            {formatPoints(balance.earnedThisMonth)}
            <span className="ml-2 text-label text-text-secondary">
              {formatMonth(balance.month)}
            </span>
          </dd>
        </div>
      </dl>
      <p className="text-label text-text-secondary">{pointsCopy.tab.notEvaluated}</p>
    </Card>
  );
}
