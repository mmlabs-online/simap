import type { ReactNode } from "react";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { missionsCopy } from "../copy/missions";

export type ListFrameProps = {
  status: "loading" | "error" | "ready";
  errorCode: string | null;
  refreshErrorCode?: string | null;
  moreErrorCode?: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  isEmpty: boolean;
  emptyText: string;
  /** The one polite status line of the surface. */
  liveText: string;
  onLoadMore: () => void;
  onRetry: () => void;
  children: ReactNode;
};

/** Loading, error, empty and Load more around a list of cards; the cards are the children. */
export function MissionListFrame(p: ListFrameProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p role="status" className="sr-only">
        {p.liveText}
      </p>
      {p.status === "loading" && (
        <div aria-busy="true" className="h-24 animate-pulse rounded-lg bg-canvas" />
      )}
      {p.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(p.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={p.onRetry}>
            {missionsCopy.retry}
          </Button>
        </div>
      )}
      {p.status === "ready" && p.refreshErrorCode != null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {missionsCopy.refreshFailed} {apiErrorMessage(p.refreshErrorCode)}
        </p>
      )}
      {p.status === "ready" && p.isEmpty && (
        <p className="text-label text-text-secondary">{p.emptyText}</p>
      )}
      {p.status === "ready" && !p.isEmpty && (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">{p.children}</ul>
      )}
      {p.status === "ready" && p.hasMore && (
        <div className="flex flex-col items-start gap-2">
          {p.moreErrorCode != null && (
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(p.moreErrorCode)}
            </p>
          )}
          <Button variant="tonal" disabled={p.loadingMore} onClick={p.onLoadMore}>
            {p.loadingMore ? missionsCopy.loadingMore : missionsCopy.loadMore}
          </Button>
        </div>
      )}
    </div>
  );
}
