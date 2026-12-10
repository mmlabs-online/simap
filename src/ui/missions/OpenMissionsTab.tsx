"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { MissionListItem } from "@/lib/points/missions";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { useApiFetch } from "../auth/api-fetch-context";
import { missionsCopy } from "../copy/missions";
import { createMissionsApi, type MissionListPage } from "./missions-api";
import { claimErrorAction, refusalPlacement, withdrawErrorAction } from "./missions-errors";
import { MissionNotice } from "./MissionNotice";
import { MissionCard } from "./MissionCard";
import { MissionListFrame } from "./MissionListFrame";
import type { useMissionPages } from "./useMissionPages";

type List = ReturnType<typeof useMissionPages<MissionListPage>>;

/** Open tab: the page's open list as cards. Done and Withdraw reload the list instead of patching rows. */
export function OpenMissionsTab({
  list,
  superAdmin,
  onPointsOff,
}: {
  list: List;
  superAdmin: boolean;
  onPointsOff: () => void;
}) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [live, setLive] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const busyRef = useRef(new Set<string>());
  const { refresh } = list;

  const act = useCallback(
    async (item: MissionListItem, kind: "claim" | "withdraw") => {
      if (busyRef.current.has(item.id)) return;
      busyRef.current.add(item.id);
      setBusyIds(new Set(busyRef.current));
      setErrors(({ [item.id]: _drop, ...rest }) => rest);
      setLive("");
      setNotice(null);
      const r = await (kind === "claim" ? api.claim(item.id) : api.withdraw(item.id));
      busyRef.current.delete(item.id);
      setBusyIds(new Set(busyRef.current));
      if (r.ok) {
        setLive(kind === "claim" ? missionsCopy.open.claimSent : missionsCopy.open.claimWithdrawn);
        await refresh();
        return;
      }
      const action = kind === "claim" ? claimErrorAction(r) : withdrawErrorAction(r);
      if (action.kind === "points-off") {
        onPointsOff();
        return;
      }
      const place = refusalPlacement(action);
      if (place.card !== null) {
        const text = place.card;
        setErrors((e) => ({ ...e, [item.id]: text }));
      }
      setNotice(place.notice);
      if (action.kind === "reload") {
        await refresh();
      }
    },
    [api, refresh, onPointsOff],
  );

  const today = workDateUtc7(new Date());
  return (
    <>
      <MissionNotice text={notice} />
      <MissionListFrame
        status={list.status}
        errorCode={list.errorCode}
        refreshErrorCode={list.refreshErrorCode}
        moreErrorCode={list.moreErrorCode}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        isEmpty={list.items.length === 0}
        emptyText={missionsCopy.open.empty}
        liveText={
          live !== ""
            ? live
            : list.status === "ready" && list.items.length > 0
              ? missionsCopy.open.showing(list.items.length)
              : ""
        }
        onLoadMore={() => void list.loadMore()}
        onRetry={() => void list.reload()}
      >
        {list.items.map((item) => (
          <li key={item.id}>
            <MissionCard
              item={item}
              today={today}
              superAdmin={superAdmin}
              busy={busyIds.has(item.id)}
              errorText={errors[item.id] ?? null}
              onDone={() => void act(item, "claim")}
              onWithdraw={() => void act(item, "withdraw")}
            />
          </li>
        ))}
      </MissionListFrame>
    </>
  );
}
