"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  eventRankingMode,
  type AnyRankingBoard,
  type EventRankingBoard,
  type RankingBoard,
  type RankingBoardSet,
  type RankingDto,
} from "@/lib/points/ranking";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { createMembersApi } from "../members/members-api";
import { useMemberPhotos } from "../members/useMemberPhotos";
import type { Atlas } from "../roomlayout/loadAtlas";
import { useAtlas } from "../roomlayout/useAtlas";
import { createPointsMemberApi } from "./points-member-api";
import { usePointsGate } from "./points-gate";
import { RankingView, type RankingViewProps } from "./RankingView";

type Api = ReturnType<typeof createPointsMemberApi>;
type Loaded = ReturnType<typeof useLoaded<RankingDto>>;
type Shared = { atlas: Atlas | null };

/**
 * Cookie boards (PTS-08, D226), inside the token's org: richest, top earners and top spenders of the week, or the two
 * event boards while an Admin has the event ranking on (D241). The switch is read on every visit, not from the points
 * gate, which caches the settings per org.
 */
export function RankingPage() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const { atlas } = useAtlas();
  const loadSettings = useCallback(() => api.settings(), [api]);
  const settings = useLoaded(loadSettings);
  const mode = eventRankingMode(settings.data);

  if (mode === null) {
    const modeError =
      settings.status === "error"
        ? {
            errorCode: settings.errorCode ?? "internal",
            onRetry: () => void settings.reload(),
          }
        : undefined;
    return <Boards atlas={atlas} states={null} modeError={modeError} />;
  }
  return mode ? (
    <EventBoards api={api} atlas={atlas} onStale={settings.reload} />
  ) : (
    <NormalBoards api={api} atlas={atlas} />
  );
}

function useBoard(api: Api, board: AnyRankingBoard) {
  const load = useCallback(() => api.ranking(board), [api, board]);
  return useLoaded(load);
}

function NormalBoards({ api, atlas }: Shared & { api: Api }) {
  const states: Record<RankingBoard, Loaded> = {
    richest: useBoard(api, "richest"),
    earners: useBoard(api, "earners"),
    spenders: useBoard(api, "spenders"),
  };
  return <Boards atlas={atlas} states={states} />;
}

function EventBoards({ api, atlas, onStale }: Shared & { api: Api; onStale: () => unknown }) {
  const states: Record<EventRankingBoard, Loaded> = {
    eventRichest: useBoard(api, "eventRichest"),
    eventEarners: useBoard(api, "eventEarners"),
  };
  // The Admin switched the event off after the settings were read: read them again, once.
  const stale = Object.values(states).some((s) => s.errorCode === "not_allowed");
  useEffect(() => {
    if (stale) onStale();
  }, [stale, onStale]);
  return <Boards atlas={atlas} states={states} />;
}

/** The shared part of both board sets: profile photos, the points-off answer and the view. */
function Boards(
  p: Shared & {
    states: RankingBoardSet<Loaded> | null;
    modeError?: RankingViewProps["modeError"];
  },
) {
  const apiFetch = useApiFetch();
  const gate = usePointsGate();
  const entries = Object.entries(p.states ?? {}) as [AnyRankingBoard, Loaded][];

  // Profile photos of the listed members (D227); the pixel head stays when there is none or it fails.
  const membersApi = useMemo(() => createMembersApi(apiFetch), [apiFetch]);
  const photos = new Map<string, { id: string; hasPhoto: boolean; photoVersion: number }>();
  for (const [, state] of entries) {
    for (const i of state.data?.items ?? []) {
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
  const off = entries.some(([, s]) => s.errorCode === "points_off");
  useEffect(() => {
    if (off) markOff();
  }, [off, markOff]);

  const boards =
    p.states &&
    (Object.fromEntries(
      entries.map(([b, s]) => [
        b,
        {
          status: s.status,
          data: s.data,
          errorCode: s.errorCode,
          onRetry: () => void s.reload(),
        },
      ]),
    ) as RankingViewProps["boards"]);
  return (
    <RankingView
      gate={gate.state}
      boards={boards}
      modeError={p.modeError}
      atlas={p.atlas}
      photoUrl={(id) => {
        const r = photos.get(id);
        return r ? photoOf(r) : null;
      }}
    />
  );
}
