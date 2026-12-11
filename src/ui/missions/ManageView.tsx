"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { MissionListItem } from "@/lib/points/missions";
import { useApiFetch } from "../auth/api-fetch-context";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Chip";
import { missionsCopy } from "../copy/missions";
import { Icon } from "../Icon";
import { CloseMissionDialog } from "./CloseMissionDialog";
import { MissionFormDialog } from "./MissionFormDialog";
import { MissionClaimsPanel } from "./MissionClaimsPanel";
import { MissionListFrame, type ListFrameProps } from "./MissionListFrame";
import { MissionNotice } from "./MissionNotice";
import { createMissionsApi } from "./missions-api";
import { claimedText, dueText, rewardText } from "./missions-state";
import { useMissionPages } from "./useMissionPages";

export type ManageViewProps = Omit<
  ListFrameProps,
  "children" | "isEmpty" | "emptyText" | "liveText"
> & {
  items: MissionListItem[];
  superAdmin: boolean;
  /** A refusal that survives the refresh (the mission may have left the list). */
  notice: string | null;
  /** The announcement of the last change. */
  live: string;
  onNew: () => void;
  onEdit: (item: MissionListItem) => void;
  onCloseMission: (item: MissionListItem) => void;
  /** A decision was sent: the lists around the claims panel must refresh. */
  onClaimsChanged?: () => void;
  /** Lets the container move focus to the heading after a Close removes the focused button. */
  headingRef?: React.Ref<HTMLHeadingElement>;
};

/** The caller's missions (own; every mission for an Admin). Pure. */
export function ManageView({
  items,
  superAdmin,
  notice,
  live,
  onNew,
  onEdit,
  onCloseMission,
  onClaimsChanged,
  headingRef,
  ...frame
}: ManageViewProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <MissionNotice text={notice} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-title text-text-primary outline-none">
          {missionsCopy.manage.heading}
        </h2>
        {superAdmin ? (
          <p className="text-label text-text-secondary">{missionsCopy.manage.superAdminNote}</p>
        ) : (
          <Button onClick={onNew}>
            <Icon name="add" size={18} />
            {missionsCopy.manage.newMission}
          </Button>
        )}
      </div>
      <MissionListFrame
        {...frame}
        isEmpty={items.length === 0}
        emptyText={missionsCopy.manage.empty}
        liveText={
          live !== ""
            ? live
            : frame.status === "ready" && items.length > 0
              ? missionsCopy.manage.showing(items.length)
              : ""
        }
      >
        {items.map((item) => (
          <li key={item.id}>
            <ManageMissionCard
              item={item}
              onEdit={onEdit}
              onCloseMission={onCloseMission}
              onClaimsChanged={onClaimsChanged}
            />
          </li>
        ))}
      </MissionListFrame>
    </div>
  );
}

function ManageMissionCard({
  item,
  onEdit,
  onCloseMission,
  onClaimsChanged,
}: {
  item: MissionListItem;
  onEdit: (item: MissionListItem) => void;
  onCloseMission: (item: MissionListItem) => void;
  onClaimsChanged?: () => void;
}) {
  const [reviewing, setReviewing] = useState(false);
  const panelId = useId();
  const open = item.status === "open";
  const waiting = item.pendingCount ?? 0;
  return (
    <Card as="article" className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-title text-text-primary">{item.title}</h3>
        <Pill
          label={open ? missionsCopy.manage.statusOpen : missionsCopy.manage.statusClosed}
          icon={open ? "flag" : "lock"}
          tone={open ? "success" : "neutral"}
        />
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-secondary">
        <span className="inline-flex items-center gap-1 font-semibold text-text-primary">
          <Icon name="star" size={16} filled />
          {rewardText(item.rewardPoints)}
        </span>
        <span>{dueText(item.dueDate)}</span>
        <span>{claimedText(item.takenCount, item.maxClaimants)}</span>
        {waiting > 0 && <span>{missionsCopy.manage.waiting(waiting)}</span>}
        {!item.isMine && (
          <span className="break-words">
            {missionsCopy.manage.createdBy(
              item.createdBy.displayName ?? missionsCopy.manage.unknownMember,
            )}
          </span>
        )}
      </p>
      {open && item.canManage && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="tonal"
            aria-label={missionsCopy.manage.editLabel(item.title)}
            onClick={() => onEdit(item)}
          >
            {missionsCopy.manage.edit}
          </Button>
          <Button
            variant="tonal"
            aria-label={missionsCopy.manage.closeLabel(item.title)}
            onClick={() => onCloseMission(item)}
          >
            {missionsCopy.manage.close}
          </Button>
        </div>
      )}
      {item.canManage && (waiting > 0 || reviewing) && (
        <div className="flex min-w-0 flex-col gap-2">
          <div>
            <Button
              variant="tonal"
              aria-expanded={reviewing}
              aria-controls={panelId}
              aria-label={
                reviewing ? undefined : missionsCopy.manage.reviewLabel(waiting, item.title)
              }
              onClick={() => setReviewing((v) => !v)}
            >
              {reviewing ? missionsCopy.manage.hideClaims : missionsCopy.manage.review(waiting)}
            </Button>
          </div>
          <div id={panelId} hidden={!reviewing}>
            {reviewing && <MissionClaimsPanel mission={item} onChanged={onClaimsChanged ?? noop} />}
          </div>
        </div>
      )}
    </Card>
  );
}

const noop = () => {};

type Dialog =
  | { kind: "new" }
  | { kind: "edit"; mission: MissionListItem }
  | { kind: "close"; mission: MissionListItem };

/** Manage tab: loads the caller's missions and runs the create, edit and close dialogs. */
export function ManageTab({
  superAdmin,
  onChanged,
  onPointsOff,
}: {
  superAdmin: boolean;
  /** Tell the page to refresh the open list (and so `waiting`). */
  onChanged: () => void;
  onPointsOff: () => void;
}) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const list = useMissionPages(api.manage);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [live, setLive] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const { refresh } = list;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [headingFocus, setHeadingFocus] = useState(0);
  // A closed mission loses its Close button, so focus goes to the list heading.
  useEffect(() => {
    if (headingFocus > 0) headingRef.current?.focus();
  }, [headingFocus]);

  const off = list.errorCode === "points_off" || list.moreErrorCode === "points_off";
  useEffect(() => {
    if (off) onPointsOff();
  }, [off, onPointsOff]);

  const done = useCallback(
    (announce: string) => {
      setDialog(null);
      setNotice(null);
      setLive(announce);
      void refresh();
      onChanged();
    },
    [refresh, onChanged],
  );
  const reload = useCallback(
    (text: string) => {
      setDialog(null);
      setLive("");
      setNotice(text);
      void refresh();
      onChanged();
    },
    [refresh, onChanged],
  );
  const dismiss = useCallback(() => setDialog(null), []);

  return (
    <>
      <ManageView
        items={list.items}
        status={list.status}
        errorCode={list.errorCode}
        refreshErrorCode={list.refreshErrorCode}
        moreErrorCode={list.moreErrorCode}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        superAdmin={superAdmin}
        notice={notice}
        live={live}
        headingRef={headingRef}
        onClaimsChanged={() => {
          void refresh();
          onChanged();
        }}
        onLoadMore={() => void list.loadMore()}
        onRetry={() => void list.reload()}
        onNew={() => {
          setNotice(null);
          setLive("");
          setDialog({ kind: "new" });
        }}
        onEdit={(mission) => {
          setNotice(null);
          setLive("");
          setDialog({ kind: "edit", mission });
        }}
        onCloseMission={(mission) => {
          setNotice(null);
          setLive("");
          setDialog({ kind: "close", mission });
        }}
      />
      {dialog?.kind === "new" && (
        <MissionFormDialog key="new" onClose={dismiss} onDone={done} onReload={reload} />
      )}
      {dialog?.kind === "edit" && (
        <MissionFormDialog
          key={dialog.mission.id}
          mission={dialog.mission}
          onClose={dismiss}
          onDone={done}
          onReload={reload}
        />
      )}
      {dialog?.kind === "close" && (
        <CloseMissionDialog
          key={dialog.mission.id}
          mission={dialog.mission}
          onClose={dismiss}
          onDone={(announce) => {
            done(announce);
            setHeadingFocus((n) => n + 1);
          }}
          onReload={reload}
        />
      )}
    </>
  );
}
