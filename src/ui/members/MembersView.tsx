import type { ReactNode } from "react";
import type { MemberDto, MemberStatusFilter } from "@/lib/members/types";
import { apiErrorMessage } from "../copy/api";
import { membersCopy } from "../copy/members";
import { pointsCopy } from "../copy/points";
import { shellCopy } from "../copy/shell";
import { Avatar } from "../Avatar";
import { Button } from "../Button";
import { Card } from "../Card";
import { FilterChips, Pill } from "../Chip";
import { FilledInput } from "../FilledInput";
import { TABLE_CELL, TABLE_HEAD, TABLE_REFS, TABLE_ROW } from "../table";
import { syncErrorMessage, syncLabel } from "./member-sync-state";
import { GiftButton, type GiftControl } from "../gifts/GiftButton";
import { ThanksButton, type ThanksControl } from "../kudos/ThanksButton";
import { canGrantTo } from "../points/grant-form";
import { moreCount, STATUS_FILTERS } from "./members-state";
import { BulkGrantBar, type BulkControl } from "./BulkGrantBar";
import { PendingInvitations } from "./PendingInvitations";
import type { MemberSyncControl } from "./useMemberSync";
import type { InvitationsState } from "./usePendingInvitations";

export type MembersViewProps = {
  status: "loading" | "error" | "ready";
  items: MemberDto[];
  errorCode: string | null;
  canManage: boolean;
  /** Viewer is an Admin: only they may deactivate or reactivate an Admin row (D122). */
  canChangeAdmins?: boolean;
  search: string;
  statusFilter: MemberStatusFilter;
  /** True when the committed search text is non-blank. */
  searching: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  invitations: InvitationsState | null;
  /** Manager+ with sync configured; null hides the control. */
  sync?: MemberSyncControl | null;
  headerAction?: ReactNode;
  /** Blob URL of a member's loaded photo, or null (initials). */
  photoUrl?: (m: MemberDto) => string | null;
  onSearch: (value: string) => void;
  onSearchCommit: () => void;
  onStatusFilter: (value: MemberStatusFilter) => void;
  onRetry: () => void;
  onLoadMore: () => void;
  onEdit: (member: MemberDto) => void;
  onDeactivate: (member: MemberDto) => void;
  onReactivate: (member: MemberDto) => void;
  /** Admin only (not in dev-token mode): offers "Remove from org" / "Retry removal". */
  canRemove?: boolean;
  onRemove?: (member: MemberDto) => void;
  /** Points are on and the viewer is a Manager+ (PTS-05): the Grant button on grantable rows. */
  canGrantPoints?: boolean;
  /** Thanks (PTS-07): a Thank button on active other members' rows, for every tier. */
  thank?: ThanksControl;
  /** Gift cookies (PTS-16): a Gift button after the Thank button, same rule. */
  gift?: GiftControl;
  /** Points are on and the viewer is a Manager+: the Points button on every row. */
  canViewPoints?: boolean;
  onGrantPoints?: (member: MemberDto) => void;
  onViewPoints?: (member: MemberDto) => void;
  /** Admin with points on (PTS-05): the member's name opens their cookies. Absent keeps plain text. */
  onNameClick?: (member: MemberDto) => void;
  /** Polite status line text (e.g. "Granted 20 points to Lan."). */
  notice?: string;
  /** Admin with points on (PTS-15): row checkboxes, the selection bar and Select all. Null or absent hides them. */
  bulk?: BulkControl | null;
};

/** The Members page body. Pure: data and handlers come from props. */
export function MembersView(p: MembersViewProps) {
  const filtered = p.searching || p.statusFilter !== "active";
  const boxes = p.bulk?.status === "ready" ? p.bulk : null;

  return (
    <div className="page-content flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-display text-text-primary">{shellCopy.pages.members.title}</h1>
        {p.headerAction}
      </div>
      <p className="text-label text-text-secondary">{membersCopy.accountsNote}</p>

      {p.canManage && p.sync && <SyncControl sync={p.sync} />}

      <div className="flex flex-wrap items-center gap-3">
        <FilledInput
          className="flex-1 min-w-56"
          type="search"
          value={p.search}
          aria-label={membersCopy.search.label}
          placeholder={membersCopy.search.placeholder}
          onChange={(e) => p.onSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") p.onSearchCommit();
          }}
        />
        <FilterChips
          options={STATUS_FILTERS}
          value={p.statusFilter}
          onChange={p.onStatusFilter}
          ariaLabel={membersCopy.statusFilterLabel}
        />
      </div>

      {p.bulk && <BulkGrantBar bulk={p.bulk} />}

      <p role="status" className="text-label text-text-secondary empty:sr-only">
        {p.notice ?? ""}
      </p>

      {p.status === "loading" && (
        <Card className="h-40 animate-pulse">
          <div aria-busy="true" className="h-full" />
        </Card>
      )}

      {p.status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(p.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={p.onRetry}>
            {membersCopy.retry}
          </Button>
        </Card>
      )}

      {p.status === "ready" && p.items.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <p className="text-label text-text-secondary">
            {filtered ? membersCopy.emptyFiltered : shellCopy.pages.members.empty}
          </p>
        </Card>
      )}

      {p.status === "ready" && p.items.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-224 border-collapse">
            <thead>
              <tr className="border-b border-divider">
                {boxes && (
                  <th scope="col" className={TABLE_HEAD}>
                    <label className={CHECK_LABEL}>
                      <input
                        type="checkbox"
                        className="size-5"
                        checked={boxes.header === "all"}
                        ref={(el) => {
                          if (el) el.indeterminate = boxes.header === "some";
                        }}
                        onChange={boxes.onToggleLoaded}
                      />
                      <span className="sr-only">{pointsCopy.bulk.selectLoaded}</span>
                    </label>
                  </th>
                )}
                <th className={TABLE_HEAD}>{membersCopy.columns.name}</th>
                <th className={TABLE_HEAD}>{membersCopy.columns.email}</th>
                <th className={TABLE_HEAD}>{membersCopy.columns.code}</th>
                <th className={TABLE_HEAD}>{membersCopy.columns.group}</th>
                <th className={TABLE_HEAD}>{membersCopy.columns.status}</th>
                <th className={TABLE_HEAD}>{membersCopy.columns.seats}</th>
                <th className={TABLE_HEAD}>{membersCopy.columns.devices}</th>
                {(p.canManage || p.thank || p.gift) && (
                  <th className={TABLE_HEAD}>{membersCopy.columns.actions}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {p.items.map((m) => (
                <MemberRow key={m.id} m={m} p={p} />
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {p.status === "ready" && p.hasMore && (
        <div>
          <Button variant="tonal" disabled={p.loadingMore} onClick={p.onLoadMore}>
            {p.loadingMore ? membersCopy.loadingMore : membersCopy.loadMore}
          </Button>
        </div>
      )}

      {p.invitations !== null && <PendingInvitations state={p.invitations} />}
    </div>
  );
}

const CHECK_LABEL = "flex min-h-control min-w-11 cursor-pointer items-center justify-center";

function SelectCell({ m, bulk }: { m: MemberDto; bulk: BulkControl }) {
  const reasonId = `self-${m.id}`;
  if (bulk.isSelf(m)) {
    return (
      <td className={TABLE_CELL}>
        <label className={CHECK_LABEL}>
          <input
            type="checkbox"
            className="size-5"
            disabled
            aria-label={pointsCopy.bulk.selectOne(m.displayName)}
            aria-describedby={reasonId}
          />
        </label>
        <span id={reasonId} className="sr-only">
          {pointsCopy.bulk.selfReason}
        </span>
      </td>
    );
  }
  if (!bulk.isSelectable(m)) return <td className={TABLE_CELL} />;
  const ticked = bulk.isTicked(m);
  return (
    <td className={TABLE_CELL}>
      <label className={CHECK_LABEL}>
        <input
          type="checkbox"
          className="size-5"
          aria-label={pointsCopy.bulk.selectOne(m.displayName)}
          checked={ticked}
          disabled={bulk.atCap && !ticked}
          onChange={() => bulk.onToggle(m)}
        />
      </label>
    </td>
  );
}

function SyncControl({ sync }: { sync: MemberSyncControl }) {
  const error = syncErrorMessage(sync.state, sync.errorCode);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="tonal" size="sm" disabled={sync.running} onClick={sync.runNow}>
        {sync.running ? membersCopy.sync.running : membersCopy.sync.button}
      </Button>
      <span className="text-label text-text-secondary">{syncLabel(sync.state, new Date())}</span>
      {error !== null && (
        <span role="alert" className="text-label font-semibold text-danger">
          {error}
        </span>
      )}
    </div>
  );
}

function MemberRow({ m, p }: { m: MemberDto; p: MembersViewProps }) {
  const deactivated = m.status === "deactivated";
  const seatMore = moreCount(m.seatCount, m.seats.length);
  const deviceMore = m.deviceCount === null ? 0 : moreCount(m.deviceCount, m.devices.length);
  return (
    <tr className={`${TABLE_ROW} ${deactivated ? "bg-canvas" : ""}`}>
      {p.bulk?.status === "ready" && <SelectCell m={m} bulk={p.bulk} />}
      <td className={`${TABLE_CELL} max-w-64 font-semibold`}>
        <span className="flex min-w-0 items-center gap-2">
          <Avatar name={m.displayName} src={p.photoUrl?.(m) ?? null} size={32} />
          {p.onNameClick ? (
            <button
              type="button"
              className="min-h-control min-w-0 cursor-pointer truncate text-left font-semibold underline decoration-dotted underline-offset-4 hover:decoration-solid"
              title={m.displayName}
              aria-label={pointsCopy.memberView.buttonLabel(m.displayName)}
              onClick={() => p.onNameClick?.(m)}
            >
              {m.displayName}
            </button>
          ) : (
            <span className="min-w-0 truncate" title={m.displayName}>
              {m.displayName}
            </span>
          )}
        </span>
      </td>
      <td className={`${TABLE_CELL} break-all`}>{m.email ?? membersCopy.hiddenEmail}</td>
      <td className={TABLE_CELL}>{m.employeeCode ?? membersCopy.noCode}</td>
      <td className={TABLE_CELL}>
        {m.group ? (
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-full border border-divider"
              style={{ backgroundColor: m.group.color }}
            />
            {m.group.name}
          </span>
        ) : (
          membersCopy.noGroup
        )}
      </td>
      <td className={TABLE_CELL}>
        <span className="flex flex-wrap items-center gap-1">
          <Pill
            dot
            tone={m.status === "active" ? "success" : "neutral"}
            label={membersCopy.statusLabels[m.status]}
          />
          {m.leftOrgAt !== null && <Pill tone="warning" label={membersCopy.leftOrg} />}
          {p.canManage && m.removalPending && (
            <Pill tone="warning" label={membersCopy.removalPending} />
          )}
        </span>
      </td>
      <td className={TABLE_CELL}>
        {m.seatCount}
        {m.seats.length > 0 && (
          <ul className={TABLE_REFS}>
            {m.seats.map((s) => (
              <li key={s.id}>{s.code}</li>
            ))}
            {seatMore > 0 && <li>{membersCopy.moreRefs(seatMore)}</li>}
          </ul>
        )}
      </td>
      <td className={TABLE_CELL}>
        {m.deviceCount === null ? (
          <>
            <span aria-hidden="true">{membersCopy.hiddenDevices}</span>
            <span className="sr-only">{membersCopy.hiddenDevicesLabel}</span>
          </>
        ) : (
          m.deviceCount
        )}
        {m.devices.length > 0 && (
          <ul className={TABLE_REFS}>
            {m.devices.map((d) => (
              <li key={d.id}>{membersCopy.deviceRef(d.name, d.inventoryNumber, d.role)}</li>
            ))}
            {deviceMore > 0 && <li>{membersCopy.moreRefs(deviceMore)}</li>}
          </ul>
        )}
      </td>
      {(p.canManage || p.thank || p.gift) && (
        <td className={TABLE_CELL}>
          <div className="flex flex-wrap items-center gap-2">
            {p.thank?.can(m.id, canGrantTo(m)) && (
              <ThanksButton
                variant="text"
                name={m.displayName}
                onClick={() => p.thank?.open({ id: m.id, displayName: m.displayName })}
              />
            )}
            {p.gift?.can(m.id, canGrantTo(m)) && (
              <GiftButton
                variant="text"
                name={m.displayName}
                onClick={() => p.gift?.open({ id: m.id, displayName: m.displayName })}
              />
            )}
            {p.canManage && (
              <>
                {p.canGrantPoints && p.onGrantPoints && canGrantTo(m) && (
                  <Button
                    variant="tonal"
                    size="sm"
                    aria-label={pointsCopy.grant.buttonLabel(m.displayName)}
                    onClick={() => p.onGrantPoints?.(m)}
                  >
                    {pointsCopy.grant.button}
                  </Button>
                )}
                {p.canViewPoints && p.onViewPoints && (
                  <Button
                    variant="tonal"
                    size="sm"
                    aria-label={pointsCopy.memberView.buttonLabel(m.displayName)}
                    onClick={() => p.onViewPoints?.(m)}
                  >
                    {pointsCopy.memberView.button}
                  </Button>
                )}
                <Button
                  variant="tonal"
                  size="sm"
                  icon="edit"
                  aria-label={membersCopy.editLabel(m.displayName)}
                  onClick={() => p.onEdit(m)}
                >
                  {membersCopy.edit}
                </Button>
                {m.isAdmin && !p.canChangeAdmins ? null : deactivated ? (
                  <Button
                    variant="tonal"
                    size="sm"
                    aria-label={membersCopy.reactivateLabel(m.displayName)}
                    onClick={() => p.onReactivate(m)}
                  >
                    {membersCopy.reactivate}
                  </Button>
                ) : (
                  <Button
                    variant="danger"
                    size="sm"
                    aria-label={membersCopy.deactivateLabel(m.displayName)}
                    onClick={() => p.onDeactivate(m)}
                  >
                    {membersCopy.deactivate}
                  </Button>
                )}
                {p.canRemove && p.onRemove && m.leftOrgAt === null && (
                  <Button
                    variant="danger"
                    size="sm"
                    aria-label={
                      m.removalPending
                        ? membersCopy.retryRemoveLabel(m.displayName)
                        : membersCopy.removeLabel(m.displayName)
                    }
                    onClick={() => p.onRemove?.(m)}
                  >
                    {m.removalPending ? membersCopy.retryRemove : membersCopy.remove}
                  </Button>
                )}
              </>
            )}
          </div>
        </td>
      )}
    </tr>
  );
}
