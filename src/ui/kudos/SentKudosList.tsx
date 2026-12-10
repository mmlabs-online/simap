"use client";

import { useEffect, useMemo } from "react";
import type { SentKudosItem } from "@/lib/points/kudos";
import { useApiFetch } from "../auth/api-fetch-context";
import { Button } from "../Button";
import { Card } from "../Card";
import { apiErrorMessage } from "../copy/api";
import { kudosCopy } from "../copy/kudos";
import { usePointsGate } from "../points/points-gate";
import { usePointsHistory } from "../points/usePointsHistory";
import { createKudosApi } from "./kudos-api";
import { sentDate } from "./thanks-form";

export type SentKudosViewProps = {
  items: SentKudosItem[];
  status: "loading" | "error" | "ready";
  errorCode: string | null;
  moreErrorCode?: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
};

/** The sender's Thanks rows, newest first. Pure. No amount: the sender's balance does not change. */
export function SentKudosView(p: SentKudosViewProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h2 className="text-subtitle text-text-primary">
        {kudosCopy.sentList.title} {kudosCopy.sentList.zone}
      </h2>
      {p.status === "loading" && (
        <div aria-busy="true" className="h-16 animate-pulse rounded-lg bg-canvas" />
      )}
      {p.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(p.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={p.onRetry}>
            {kudosCopy.sentList.retry}
          </Button>
        </div>
      )}
      {p.status === "ready" && p.items.length === 0 && (
        <p className="text-label text-text-secondary">{kudosCopy.sentList.empty}</p>
      )}
      {p.status === "ready" && p.items.length > 0 && (
        <ul className="m-0 list-none p-0">
          {p.items.map((item) => (
            <li key={item.id} className="min-w-0 border-b border-divider py-3 last:border-b-0">
              <p className="font-semibold text-text-primary">
                {item.to.displayName === null
                  ? kudosCopy.sentList.toFormer
                  : kudosCopy.sentList.to(item.to.displayName)}
              </p>
              <p className="mt-1 break-words text-label text-text-primary">{item.reason}</p>
              <p className="mt-1 text-label text-text-secondary">
                <time dateTime={item.createdAt}>{sentDate(item.createdAt)}</time>
              </p>
            </li>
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
            {p.loadingMore ? kudosCopy.sentList.loadingMore : kudosCopy.sentList.loadMore}
          </Button>
        </div>
      )}
    </div>
  );
}

/** My Portal -> Points: the Thanks the caller sent. */
export function SentKudosCard() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createKudosApi(apiFetch), [apiFetch]);
  const gate = usePointsGate();
  const sent = usePointsHistory(api.sent);
  const off = sent.errorCode === "points_off" || sent.moreErrorCode === "points_off";
  const markOff = gate.markOff;
  useEffect(() => {
    if (off) markOff();
  }, [off, markOff]);
  return (
    <Card className="p-4">
      <SentKudosView
        items={sent.items}
        status={sent.status}
        errorCode={sent.errorCode}
        moreErrorCode={sent.moreErrorCode}
        hasMore={sent.hasMore}
        loadingMore={sent.loadingMore}
        onLoadMore={() => void sent.loadMore()}
        onRetry={() => void sent.reload()}
      />
    </Card>
  );
}
