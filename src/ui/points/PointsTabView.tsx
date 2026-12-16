import type { ReactNode } from "react";
import type { PointsBalanceDto } from "@/lib/points/history";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { Button } from "../Button";
import { Card } from "../Card";
import { HistoryList, type HistoryListProps } from "./HistoryList";
import { PointsCard } from "./PointsCard";
import { CookieShortcutCards } from "./ShortcutCards";

export type PointsTabViewProps = {
  status: "loading" | "error" | "ready";
  balance: PointsBalanceDto | null;
  errorCode: string | null;
  onRetry: () => void;
  history: HistoryListProps;
  /** The cross-org total (PTS-08), rendered below the card. */
  crossOrg?: ReactNode;
  /** The read-only SiLoteri card (GAM-05), rendered after the shortcut cards. */
  lottery?: ReactNode;
  /** The Thanks the caller sent (PTS-07), rendered after the History card. */
  sent?: ReactNode;
};

/** The My Portal Points tab body: card and paged history. Pure. */
export function PointsTabView(p: PointsTabViewProps) {
  return (
    <div className="flex min-w-0 flex-col gap-4" aria-busy={p.status === "loading"}>
      {p.status === "loading" && (
        <Card className="h-32 animate-pulse">
          <div aria-busy="true" className="h-full" />
        </Card>
      )}
      {p.status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(p.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={p.onRetry}>
            {pointsCopy.tab.retry}
          </Button>
        </Card>
      )}
      {p.status === "ready" && p.balance && (
        <PointsCard balance={p.balance} title={pointsCopy.tab.title} variant="member" />
      )}
      {p.crossOrg}
      <CookieShortcutCards />
      {p.lottery}
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-subtitle text-text-primary">
          {pointsCopy.history.title} {pointsCopy.history.zone}
        </h2>
        <HistoryList {...p.history} variant="member" />
      </Card>
      {p.sent}
    </div>
  );
}
