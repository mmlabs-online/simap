"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { MemberDto, MemberStatusFilter } from "@/lib/members/types";
import { atLeastTier } from "@/lib/tier";
import { useApiFetch } from "../auth/api-fetch-context";
import { pointsCopy } from "../copy/points";
import { useThanks } from "../kudos/useThanks";
import { BulkGrantDialog } from "../points/BulkGrantDialog";
import { GrantPointsDialog } from "../points/GrantPointsDialog";
import { MemberPointsDialog } from "../points/MemberPointsDialog";
import { usePointsGate } from "../points/points-gate";
import { createPointsMemberApi } from "../points/points-member-api";
import { useSession } from "../session";
import { DeactivateMemberDialog } from "./DeactivateMemberDialog";
import { EditMemberDialog } from "./EditMemberDialog";
import { createMembersApi } from "./members-api";
import { listQuery } from "./members-state";
import { MembersView } from "./MembersView";
import { ReactivateMemberDialog } from "./ReactivateMemberDialog";
import { RemoveMemberDialog } from "./RemoveMemberDialog";
import { useBulkGrant } from "./useBulkGrant";
import { useMemberPhotos } from "./useMemberPhotos";
import { useMemberSync } from "./useMemberSync";
import { useMembers } from "./useMembers";
import { usePendingInvitations } from "./usePendingInvitations";

const SEARCH_DEBOUNCE_MS = 250;

type Dialog = {
  kind: "edit" | "deactivate" | "reactivate" | "remove" | "grant" | "points";
  member: MemberDto;
} | null;

/** Members page: list with search, status filter and (Manager+) edit, deactivate and reactivate. */
export function MembersPage({ headerAction }: { headerAction?: ReactNode }) {
  const apiFetch = useApiFetch();
  const session = useSession();
  const canManage = session ? atLeastTier(session.tier, "manager") : false;
  const canRemove = session ? atLeastTier(session.tier, "admin") && !session.devToken : false;
  const api = useMemo(() => createMembersApi(apiFetch), [apiFetch]);
  const pointsApi = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const gateOn = usePointsGate().on;
  const pointsOn = gateOn && canManage;
  /** Admin with points on: bulk grants (PTS-15) and the name that opens a member's cookies (PTS-05). */
  const adminPoints = !!session && atLeastTier(session.tier, "admin") && gateOn;
  const thanks = useThanks();

  const [search, setSearch] = useState("");
  const [committed, setCommitted] = useState("");
  const [statusFilter, setStatusFilter] = useState<MemberStatusFilter>("active");
  const [dialog, setDialogState] = useState<Dialog>(null);
  const [notice, setNotice] = useState("");
  const setDialog = (d: Dialog) => {
    setNotice("");
    setDialogState(d);
  };

  useEffect(() => {
    const t = setTimeout(() => setCommitted(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);

  const query = useMemo(() => listQuery(committed, statusFilter), [committed, statusFilter]);
  const members = useMembers(api, query);
  const reloadMembers = members.reload;
  const sync = useMemberSync(api, canManage, () => void reloadMembers());
  const invitations = usePendingInvitations(api, canManage);
  const photoUrl = useMemberPhotos(api, members.items);

  const bulk = useBulkGrant(pointsApi, adminPoints, members, query);

  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    void members.reload();
  };

  return (
    <>
      <MembersView
        status={members.status}
        items={members.items}
        errorCode={members.errorCode}
        canManage={canManage}
        canChangeAdmins={session ? atLeastTier(session.tier, "admin") : false}
        search={search}
        statusFilter={statusFilter}
        searching={query.q !== ""}
        hasMore={members.hasMore}
        loadingMore={members.loadingMore}
        invitations={invitations}
        sync={sync}
        headerAction={headerAction}
        photoUrl={photoUrl}
        onSearch={(v) => {
          setSearch(v);
          if (v === "") setCommitted("");
        }}
        onSearchCommit={() => setCommitted(search)}
        onStatusFilter={setStatusFilter}
        onRetry={() => void members.reload()}
        onLoadMore={() => void members.loadMore()}
        onEdit={(member) => setDialog({ kind: "edit", member })}
        onDeactivate={(member) => setDialog({ kind: "deactivate", member })}
        onReactivate={(member) => setDialog({ kind: "reactivate", member })}
        canRemove={canRemove}
        onRemove={(member) => setDialog({ kind: "remove", member })}
        canGrantPoints={pointsOn}
        canViewPoints={pointsOn}
        onGrantPoints={(member) => setDialog({ kind: "grant", member })}
        onViewPoints={(member) => setDialog({ kind: "points", member })}
        onNameClick={adminPoints ? (member) => setDialog({ kind: "points", member }) : undefined}
        notice={notice}
        bulk={bulk.control}
        thank={thanks.control}
        gift={thanks.gift}
      />
      {thanks.dialog}
      <GrantPointsDialog
        member={dialog?.kind === "grant" ? dialog.member : null}
        api={pointsApi}
        onClose={close}
        onDone={(entry) => {
          const name = dialog?.member.displayName ?? "";
          setDialogState(null);
          setNotice(pointsCopy.grant.notice(entry.amount, name));
        }}
        onGone={done}
      />
      <BulkGrantDialog
        target={bulk.target}
        api={pointsApi}
        onClose={bulk.close}
        onFinish={(report, amount) => {
          bulk.finish();
          setNotice(pointsCopy.bulk.notice(report.granted, amount));
          void members.reload();
        }}
      />
      <MemberPointsDialog
        member={dialog?.kind === "points" ? dialog.member : null}
        mode={session && atLeastTier(session.tier, "admin") ? "admin" : "manager"}
        api={pointsApi}
        onClose={close}
        onGone={done}
      />
      <EditMemberDialog
        member={dialog?.kind === "edit" ? dialog.member : null}
        groups={members.groups}
        api={api}
        photoUrl={dialog?.kind === "edit" ? photoUrl(dialog.member) : null}
        onPhotoRemoved={() => void members.reload()}
        onClose={close}
        onDone={done}
      />
      <DeactivateMemberDialog
        member={dialog?.kind === "deactivate" ? dialog.member : null}
        api={api}
        onClose={close}
        onDone={done}
      />
      <RemoveMemberDialog
        member={dialog?.kind === "remove" ? dialog.member : null}
        api={api}
        onClose={close}
        onDone={done}
      />
      <ReactivateMemberDialog
        member={dialog?.kind === "reactivate" ? dialog.member : null}
        api={api}
        onClose={close}
        onDone={done}
      />
    </>
  );
}
