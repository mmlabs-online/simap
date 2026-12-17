import type { PointsHistoryItem } from "@/lib/points/history";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { Button } from "../Button";
import { Pill } from "../Chip";
import { CookieIcon } from "../CookieIcon";
import { signedCookies } from "../copy/cookies";
import {
  amountSpoken,
  canReverse,
  entryLabel,
  formatPointsDate,
  granterText,
} from "./history-format";

export type HistoryListProps = {
  items: PointsHistoryItem[];
  status: "loading" | "error" | "ready";
  errorCode: string | null;
  /** A failed Load more; the rows stay and Load more retries the same page. */
  moreErrorCode?: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  /** Admin only: shows a Reverse button on rows that can be reversed. */
  onReverse?: (item: PointsHistoryItem) => void;
  emptyText: string;
  /** The one polite status line of the surface. */
  liveText: string;
  /** `member` adds the cookie icon beside each amount (OQ-189); the default `admin` is icon-free. */
  variant?: "member" | "admin";
};

/** Newest-first history rows with Load more. Dates come from `item.date` only; `createdAt` is never shown (PTS-04). */
export function HistoryList(p: HistoryListProps) {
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
            {pointsCopy.tab.retry}
          </Button>
        </div>
      )}
      {p.status === "ready" && p.items.length === 0 && (
        <p className="text-label text-text-secondary">{p.emptyText}</p>
      )}
      {p.status === "ready" && p.items.length > 0 && (
        <ul className="m-0 list-none p-0">
          {p.items.map((item) => (
            <HistoryRow
              key={item.id}
              item={item}
              onReverse={p.onReverse}
              member={p.variant === "member"}
            />
          ))}
        </ul>
      )}
      {p.status === "ready" && p.hasMore && (
        <div className="flex flex-col items-start gap-2">
          {p.moreErrorCode != null && (
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(p.moreErrorCode)}
            </p>
          )}
          <Button variant="tonal" disabled={p.loadingMore} onClick={p.onLoadMore}>
            {p.loadingMore ? pointsCopy.history.loadingMore : pointsCopy.history.loadMore}
          </Button>
        </div>
      )}
    </div>
  );
}

function HistoryRow({
  item,
  onReverse,
  member,
}: {
  item: PointsHistoryItem;
  onReverse?: (item: PointsHistoryItem) => void;
  member: boolean;
}) {
  const granter = granterText(item, member);
  const date = formatPointsDate(item.date);
  return (
    <li className="min-w-0 border-b border-divider py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-wrap items-center gap-2 font-semibold text-text-primary">
          {entryLabel(item)}
          {item.reversed && <Pill tone="neutral" label={pointsCopy.history.reversed} />}
        </span>
        <span className="shrink-0 font-semibold tabular-nums text-text-primary">
          <span aria-hidden="true" className="inline-flex items-center gap-1">
            {member && <CookieIcon className="shrink-0" />}
            {signedCookies(item.amount)}
          </span>
          <span className="sr-only">{amountSpoken(item.amount)}</span>
        </span>
      </div>
      {item.reason !== null && (
        <p className="mt-1 break-words text-label text-text-primary">{item.reason}</p>
      )}
      <p className="mt-1 flex flex-wrap gap-x-2 text-label text-text-secondary">
        {item.reverses !== null && <span>{pointsCopy.history.reversesEarlier}</span>}
        {granter !== null && <span>{granter}</span>}
        <time dateTime={item.date}>{date}</time>
      </p>
      {onReverse && canReverse(item) && (
        <div className="mt-2">
          <Button
            variant="tonal"
            size="sm"
            aria-label={pointsCopy.history.reverseLabel(item.amount, entryLabel(item), date)}
            onClick={() => onReverse(item)}
          >
            {pointsCopy.history.reverse}
          </Button>
        </div>
      )}
    </li>
  );
}
