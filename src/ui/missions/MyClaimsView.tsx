"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MyClaim } from "@/lib/points/missions";
import { useApiFetch } from "../auth/api-fetch-context";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Chip";
import { CookieIcon } from "../CookieIcon";
import { missionsCopy } from "../copy/missions";
import { createMissionsApi, type MissionsApi } from "./missions-api";
import { refusalPlacement, withdrawErrorAction } from "./missions-errors";
import { MissionNotice } from "./MissionNotice";
import { chip } from "./MissionCard";
import { MissionListFrame, type ListFrameProps } from "./MissionListFrame";
import { isoDayUtc7, rewardText } from "./missions-state";
import { useMissionPages } from "./useMissionPages";

export type MyClaimsViewProps = Omit<
  ListFrameProps,
  "children" | "isEmpty" | "emptyText" | "liveText"
> & {
  items: MyClaim[];
  busyIds: ReadonlySet<string>;
  errors: Readonly<Record<string, string>>;
  /** A refusal that survives the refresh (the claim may have left the list). */
  notice?: string | null;
  onWithdraw: (claim: MyClaim) => void;
};

/** The caller's own claims, newest first as given. Withdraw only on pending claims. */
export function MyClaimsView({
  items,
  busyIds,
  errors,
  notice = null,
  onWithdraw,
  ...frame
}: MyClaimsViewProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <MissionNotice text={notice} />
      <MissionListFrame
        {...frame}
        isEmpty={items.length === 0}
        emptyText={missionsCopy.myClaims.empty}
        liveText={
          frame.status === "ready" && items.length > 0
            ? missionsCopy.myClaims.showing(items.length)
            : ""
        }
      >
        {items.map((claim) => (
          <li key={claim.id}>
            <ClaimRow
              claim={claim}
              busy={busyIds.has(claim.id)}
              error={errors[claim.id] ?? null}
              onWithdraw={() => onWithdraw(claim)}
            />
          </li>
        ))}
      </MissionListFrame>
    </div>
  );
}

function ClaimRow({
  claim,
  busy,
  error,
  onWithdraw,
}: {
  claim: MyClaim;
  busy: boolean;
  error: string | null;
  onWithdraw: () => void;
}) {
  const decided = claim.decidedAt === null ? "" : isoDayUtc7(claim.decidedAt);
  return (
    <Card as="article" className="flex min-w-0 flex-col gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-title text-text-primary">{claim.mission.title}</h3>
        <Pill {...chip(claim.status)} />
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-secondary">
        <span className="inline-flex items-center gap-1">
          <CookieIcon className="shrink-0" />
          {rewardText(claim.mission.rewardPoints)}
        </span>
        <span>{missionsCopy.myClaims.claimedOn(isoDayUtc7(claim.createdAt))}</span>
        {decided !== "" && <span>{missionsCopy.myClaims.decidedOn(decided)}</span>}
      </p>
      {(claim.status === "approved" || claim.status === "rejected") && claim.note !== null && (
        <p className="whitespace-pre-line break-words text-body text-text-primary">
          {missionsCopy.myClaims.note(claim.note)}
        </p>
      )}
      {claim.status === "pending" && (
        <div>
          <Button variant="tonal" disabled={busy} onClick={onWithdraw}>
            {busy ? missionsCopy.card.withdrawing : missionsCopy.card.withdraw}
          </Button>
        </div>
      )}
      {error !== null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}

/** My claims tab: pages `my-claims`; a withdraw refreshes this list and the page's open list. */
export function MyClaimsTab({
  onChanged,
  onPointsOff,
}: {
  /** Called after a withdraw settled or a refusal that changed server state, so the open list refreshes. */
  onChanged: () => void;
  onPointsOff: () => void;
}) {
  const apiFetch = useApiFetch();
  const api: MissionsApi = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const list = useMissionPages(api.myClaims);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const busyRef = useRef(new Set<string>());
  const { refresh } = list;

  const withdraw = useCallback(
    async (claim: MyClaim) => {
      if (busyRef.current.has(claim.id)) return;
      busyRef.current.add(claim.id);
      setBusyIds(new Set(busyRef.current));
      setErrors(({ [claim.id]: _drop, ...rest }) => rest);
      setNotice(null);
      const r = await api.withdraw(claim.mission.id);
      busyRef.current.delete(claim.id);
      setBusyIds(new Set(busyRef.current));
      if (r.ok) {
        await refresh();
        onChanged();
        return;
      }
      const action = withdrawErrorAction(r);
      if (action.kind === "points-off") {
        onPointsOff();
        return;
      }
      const place = refusalPlacement(action);
      if (place.card !== null) {
        const text = place.card;
        setErrors((e) => ({ ...e, [claim.id]: text }));
      }
      setNotice(place.notice);
      if (action.kind === "reload") {
        await refresh();
        onChanged();
      }
    },
    [api, refresh, onChanged, onPointsOff],
  );

  const off = list.errorCode === "points_off" || list.moreErrorCode === "points_off";
  useEffect(() => {
    if (off) onPointsOff();
  }, [off, onPointsOff]);

  return (
    <MyClaimsView
      items={list.items}
      status={list.status}
      errorCode={list.errorCode}
      refreshErrorCode={list.refreshErrorCode}
      moreErrorCode={list.moreErrorCode}
      hasMore={list.hasMore}
      loadingMore={list.loadingMore}
      busyIds={busyIds}
      errors={errors}
      notice={notice}
      onLoadMore={() => void list.loadMore()}
      onRetry={() => void list.reload()}
      onWithdraw={(c) => void withdraw(c)}
    />
  );
}
