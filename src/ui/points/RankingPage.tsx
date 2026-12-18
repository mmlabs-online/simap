"use client";

import { useCallback, useEffect, useMemo } from "react";
import { RANKING_BOARDS } from "@/lib/points/ranking";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { createMembersApi } from "../members/members-api";
import { useMemberPhotos } from "../members/useMemberPhotos";
import { useAtlas } from "../roomlayout/useAtlas";
import { createPointsMemberApi } from "./points-member-api";
import { usePointsGate } from "./points-gate";
import { RankingView } from "./RankingView";

/** Cookie boards (PTS-08, D226): richest, top earners and top spenders of the week, inside the token's org. */
export function RankingPage() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const gate = usePointsGate();
  const { atlas } = useAtlas();
  const loadRichest = useCallback(() => api.ranking("richest"), [api]);
  const loadEarners = useCallback(() => api.ranking("earners"), [api]);
  const loadSpenders = useCallback(() => api.ranking("spenders"), [api]);
  const richest = useLoaded(loadRichest);
  const earners = useLoaded(loadEarners);
  const spenders = useLoaded(loadSpenders);
  const states = { richest, earners, spenders };

  // Profile photos of the listed members (D227); the pixel head stays when there is none or it fails.
  const membersApi = useMemo(() => createMembersApi(apiFetch), [apiFetch]);
  const photos = new Map<string, { id: string; hasPhoto: boolean; photoVersion: number }>();
  for (const b of RANKING_BOARDS) {
    for (const i of states[b].data?.items ?? []) {
      photos.set(i.memberId, {
        id: i.memberId,
        hasPhoto: i.hasPhoto,
        photoVersion: i.photoVersion,
      });
    }
  }
  const photoKey = [...photos.values()]
    .map((r) => `${r.id}:${r.hasPhoto}:${r.photoVersion}`)
    .sort()
    .join("|");
  // Keyed by value so reloads keep the cache entries.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const photoItems = useMemo(() => [...photos.values()], [photoKey]);
  const photoOf = useMemberPhotos(membersApi, photoItems);

  const markOff = gate.markOff;
  const off = RANKING_BOARDS.some((b) => states[b].errorCode === "points_off");
  useEffect(() => {
    if (off) markOff();
  }, [off, markOff]);

  const board = (b: (typeof RANKING_BOARDS)[number]) => ({
    status: states[b].status,
    data: states[b].data,
    errorCode: states[b].errorCode,
    onRetry: () => void states[b].reload(),
  });
  return (
    <RankingView
      gate={gate.state}
      boards={{ richest: board("richest"), earners: board("earners"), spenders: board("spenders") }}
      atlas={atlas}
      photoUrl={(id) => {
        const r = photos.get(id);
        return r ? photoOf(r) : null;
      }}
    />
  );
}
