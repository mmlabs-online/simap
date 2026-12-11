"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { RankingWhich } from "@/lib/points/ranking";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { useAtlas } from "../roomlayout/useAtlas";
import { createPointsMemberApi } from "./points-member-api";
import { usePointsGate } from "./points-gate";
import { RankingView } from "./RankingView";

/** Monthly ranking (PTS-08): this month or last month, inside the token's org. */
export function RankingPage() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const gate = usePointsGate();
  const { atlas } = useAtlas();
  const [which, setWhich] = useState<RankingWhich>("current");
  const load = useCallback(() => api.ranking(which), [api, which]);
  const ranking = useLoaded(load);

  const markOff = gate.markOff;
  const off = ranking.errorCode === "points_off";
  useEffect(() => {
    if (off) markOff();
  }, [off, markOff]);

  return (
    <RankingView
      gate={gate.state}
      which={which}
      onWhich={setWhich}
      status={ranking.status}
      data={ranking.data}
      errorCode={ranking.errorCode}
      onRetry={() => void ranking.reload()}
      atlas={atlas}
    />
  );
}
