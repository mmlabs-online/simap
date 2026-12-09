"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DECIDE_MAX_IDS, type MissionListItem, type PendingClaim } from "@/lib/points/missions";
import { pointsReason } from "@/lib/validate/points";
import { useApiFetch } from "../auth/api-fetch-context";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { missionsCopy } from "../copy/missions";
import type { GrantLimits } from "../points/grant-form";
import { formatPoints } from "../points/history-format";
import { usePointsGate } from "../points/points-gate";
import { createPointsMemberApi } from "../points/points-member-api";
import { DecideDialog } from "./DecideDialog";
import { DecideResult } from "./DecideResult";
import { createMissionsApi } from "./missions-api";
import { settleDecide } from "./missions-errors";
import {
  decideSummary,
  isoDayUtc7,
  pruneSelection,
  selectAllIds,
  totalPoints,
  type DecideSummary,
} from "./missions-state";

const copy = missionsCopy.claims;

export type MissionClaimsPanelViewProps = {
  title: string;
  status: "loading" | "error" | "ready";
  errorText: string | null;
  claims: PendingClaim[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onDecide: (decision: "approve" | "reject") => void;
  onClear: () => void;
  onRetry: () => void;
  /** The result panel, shown above the list. */
  result?: React.ReactNode;
};

/** The pending claims of one mission with their checkboxes and the action bar. Pure. */
export function MissionClaimsPanelView(p: MissionClaimsPanelViewProps) {
  const { ids, capped } = selectAllIds(p.claims);
  const allSelected = ids.length > 0 && ids.every((id) => p.selected.has(id));
  const n = p.selected.size;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h4 className="sr-only">{copy.heading(p.title)}</h4>
      {p.result}
      {p.status === "loading" && (
        <p aria-busy="true" className="text-label text-text-secondary">
          {copy.loading}
        </p>
      )}
      {p.status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-label text-danger">
          <span>{p.errorText ?? copy.loadFailed}</span>
          <Button variant="tonal" size="sm" onClick={p.onRetry}>
            {copy.retry}
          </Button>
        </div>
      )}
      {p.status === "ready" && p.claims.length === 0 && (
        <p className="text-label text-text-secondary">{copy.empty}</p>
      )}
      {p.status === "ready" && p.claims.length > 0 && (
        <>
          <label className="flex min-h-control cursor-pointer items-center gap-3 text-label font-semibold text-text-primary">
            <input
              type="checkbox"
              className="size-5 flex-none cursor-pointer accent-workspace-action"
              checked={allSelected}
              onChange={p.onToggleAll}
            />
            <span>{capped ? copy.selectAllCapped(DECIDE_MAX_IDS) : copy.selectAll}</span>
          </label>
          {capped && (
            <p className="text-caption text-text-secondary">{copy.capNote(DECIDE_MAX_IDS)}</p>
          )}
          <ul className="m-0 flex list-none flex-col p-0">
            {p.claims.map((c) => {
              const name = c.member.displayName ?? copy.unknownMember;
              const checked = p.selected.has(c.id);
              return (
                <li key={c.id}>
                  <label className="flex min-h-control cursor-pointer items-center gap-3 text-label text-text-primary">
                    <input
                      type="checkbox"
                      aria-label={copy.selectLabel(name)}
                      className="size-5 flex-none cursor-pointer accent-workspace-action"
                      checked={checked}
                      disabled={!checked && n >= DECIDE_MAX_IDS}
                      onChange={() => p.onToggle(c.id)}
                    />
                    <span className="min-w-0 break-words">{name}</span>
                    <span className="ml-auto shrink-0 text-caption text-text-secondary">
                      {copy.claimedOn(isoDayUtc7(c.createdAt))}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p role="status" className={n > 0 ? "text-label font-semibold text-text-primary" : "sr-only"}>
        {n > 0 ? copy.selected(n) : ""}
      </p>
      {n > 0 && (
        <div
          role="group"
          aria-label={copy.barLabel}
          className="sticky bottom-0 z-[5] flex flex-wrap gap-2 border-t border-divider bg-surface py-2"
        >
          <Button onClick={() => p.onDecide("approve")}>{copy.approve}</Button>
          <Button variant="tonal" onClick={() => p.onDecide("reject")}>
            {copy.reject}
          </Button>
          <Button variant="text" onClick={p.onClear}>
            {copy.clear}
          </Button>
        </div>
      )}
    </div>
  );
}

type Loaded =
  | { status: "loading" }
  | { status: "error"; code: string }
  | { status: "ready"; claims: PendingClaim[] };

/**
 * One mission's claims: loads the detail, runs the decide dialog and shows the result. Skipped claims stay
 * selected for a retry, decided ones leave. `onChanged` refreshes the lists around it.
 */
export function MissionClaimsPanel({
  mission,
  onChanged,
}: {
  mission: MissionListItem;
  onChanged: () => void;
}) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const markOff = usePointsGate().markOff;
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [reward, setReward] = useState(mission.rewardPoints);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [dialog, setDialog] = useState<"approve" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [limits, setLimits] = useState<GrantLimits | null>(null);
  const [summary, setSummary] = useState<DecideSummary | null>(null);
  const counter = useRef(0);
  const mounted = useRef(true);
  const busy = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [headingFocus, setHeadingFocus] = useState(0);
  useEffect(() => {
    if (headingFocus > 0) headingRef.current?.focus();
  }, [headingFocus]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const id = ++counter.current;
    const r = await api.detail(mission.id);
    if (!mounted.current || id !== counter.current) return;
    if (!r.ok) {
      if (r.code === "points_off") markOff();
      setLoaded({ status: "error", code: r.code });
      return;
    }
    const claims = r.value.mission.pendingClaims ?? [];
    setReward(r.value.mission.rewardPoints);
    setLoaded({ status: "ready", claims });
    setSelected((s) => pruneSelection(s, claims));
  }, [api, mission.id, markOff]);
  useEffect(() => {
    void load();
  }, [load]);

  const claims = loaded.status === "ready" ? loaded.claims : [];

  // The budget line is read when an approval dialog opens; a failed read leaves the check to the server.
  useEffect(() => {
    if (dialog !== "approve") return;
    let live = true;
    void createPointsMemberApi(apiFetch)
      .limits()
      .then((r) => {
        if (live && r.ok) setLimits(r.value);
      });
    return () => {
      live = false;
    };
  }, [dialog, apiFetch]);

  function open(decision: "approve" | "reject") {
    setNote("");
    setNoteError(null);
    setError(null);
    setDialog(decision);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current || dialog === null) return;
    const trimmed = note.trim() === "" ? null : pointsReason(note);
    if (note.trim() !== "" && trimmed === null) return setNoteError(missionsCopy.decide.noteError);
    busy.current = true;
    setNoteError(null);
    setError(null);
    setSubmitting(true);
    const ids = [...selected];
    const names: Record<string, string | null> = {};
    for (const c of claims) names[c.id] = c.member.displayName;
    const r = await api.decide(mission.id, { decision: dialog, claimIds: ids, note: trimmed });
    busy.current = false;
    if (!mounted.current) return;
    setSubmitting(false);
    const settled = settleDecide(r);
    if (settled.kind === "points-off") {
      setDialog(null);
      return markOff();
    }
    if (settled.kind === "error") {
      if (settled.field === "note") setNoteError(settled.text);
      else setError(settled.text);
      if (settled.written) {
        void load();
        onChanged();
      }
      return;
    }
    const sum = decideSummary(settled.report, names);
    const decided = new Set(settled.report.done.map((d) => d.id));
    setSelected((s) => new Set([...s].filter((id) => !decided.has(id))));
    setSummary(sum);
    setDialog(null);
    setHeadingFocus((n) => n + 1);
    void load();
    onChanged();
  }

  const total = totalPoints(reward, selected.size);
  const remaining = limits?.remaining ?? null;
  const budget =
    dialog === "approve" && limits !== null && limits.monthlyBudget !== null
      ? missionsCopy.decide.budget(formatPoints(remaining ?? 0), formatPoints(limits.monthlyBudget))
      : null;
  const overBudget =
    dialog === "approve" &&
    limits?.monthlyBudget != null &&
    reward * selected.size > (remaining ?? 0);

  return (
    <>
      <MissionClaimsPanelView
        title={mission.title}
        status={loaded.status}
        errorText={loaded.status === "error" ? apiErrorMessage(loaded.code) : null}
        claims={claims}
        selected={selected}
        result={
          summary && (
            <DecideResult
              summary={summary}
              headingRef={headingRef}
              onDismiss={() => setSummary(null)}
            />
          )
        }
        onToggle={(id) =>
          setSelected((s) => {
            const next = new Set(s);
            if (!next.delete(id)) next.add(id);
            return next;
          })
        }
        onToggleAll={() => {
          const { ids } = selectAllIds(claims);
          setSelected(ids.every((id) => selected.has(id)) ? new Set() : new Set(ids));
        }}
        onDecide={open}
        onClear={() => setSelected(new Set())}
        onRetry={() => {
          setLoaded({ status: "loading" });
          void load();
        }}
      />
      {dialog !== null && (
        <DecideDialog
          decision={dialog}
          count={selected.size}
          summary={
            dialog === "approve"
              ? missionsCopy.decide.approveSummary(selected.size, total)
              : missionsCopy.decide.rejectSummary(selected.size)
          }
          budget={budget}
          overBudget={overBudget}
          note={note}
          noteError={noteError}
          submitting={submitting}
          error={error}
          onNote={setNote}
          onClose={() => setDialog(null)}
          onSubmit={submit}
        />
      )}
    </>
  );
}
