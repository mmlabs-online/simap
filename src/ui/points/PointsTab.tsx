"use client";

import { useEffect, useMemo } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { pointsCopy } from "../copy/points";
import { useLoaded } from "../characters/useLoaded";
import { createPointsMemberApi } from "./points-member-api";
import { usePointsGate } from "./points-gate";
import { usePointsHistory } from "./usePointsHistory";
import { SentKudosCard } from "../kudos/SentKudosList";
import { CrossOrgTotal } from "./CrossOrgTotal";
import { PointsTabView } from "./PointsTabView";

/** My Portal -> Points: the caller's balance card and paged history (PTS-05). */
export function PointsTab() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const gate = usePointsGate();
  const me = useLoaded(api.me);
  const history = usePointsHistory(api.myHistory);

  const off =
    me.errorCode === "points_off" ||
    history.errorCode === "points_off" ||
    history.moreErrorCode === "points_off";
  const markOff = gate.markOff;
  useEffect(() => {
    if (off) markOff();
  }, [off, markOff]);

  return (
    <PointsTabView
      status={me.status}
      balance={me.data}
      errorCode={me.errorCode}
      onRetry={() => void me.reload()}
      crossOrg={<CrossOrgTotal />}
      sent={<SentKudosCard />}
      history={{
        items: history.items,
        status: history.status,
        errorCode: history.errorCode,
        moreErrorCode: history.moreErrorCode,
        hasMore: history.hasMore,
        loadingMore: history.loadingMore,
        onLoadMore: () => void history.loadMore(),
        onRetry: () => void history.reload(),
        emptyText: pointsCopy.history.empty,
        liveText:
          history.status === "ready" && history.items.length > 0
            ? pointsCopy.history.showing(history.items.length)
            : "",
      }}
    />
  );
}
