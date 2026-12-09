"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { MemberDto } from "@/lib/members/types";
import type { PointsHistoryItem } from "@/lib/points/history";
import { pointsCopy } from "../copy/points";
import { DialogField, DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import {
  REASON_MAX,
  limitsSummary,
  reasonLength,
  toGrantInput,
  validateGrantForm,
  type GrantLimits,
} from "./grant-form";
import { apiErrorMessage } from "../copy/api";
import { grantErrorAction } from "./points-errors";
import { usePointsGate } from "./points-gate";
import type { PointsMemberApi } from "./points-member-api";
import { nextRequestId, submitOutcome } from "./request-id";

export type GrantPointsDialogViewProps = {
  memberName: string;
  limits: GrantLimits | null;
  amount: string;
  reason: string;
  submitting: boolean;
  error: string | null;
  summaryId: string;
  hintId: string;
  onAmount: (v: string) => void;
  onReason: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

/** The grant form. Pure: state and handlers come from props. */
export function GrantPointsDialogView(p: GrantPointsDialogViewProps) {
  const summary = p.limits ? limitsSummary(p.limits) : null;
  return (
    <EntityFormDialog
      open
      title={pointsCopy.grant.title}
      subtitle={p.memberName}
      submitLabel={pointsCopy.grant.submit}
      submittingLabel={pointsCopy.grant.submitting}
      submitting={p.submitting}
      submitDisabled={p.limits === null || summary?.noBudget === true}
      submitDescribedBy={p.summaryId}
      error={p.error}
      onClose={p.onClose}
      onSubmit={p.onSubmit}
    >
      <p id={p.summaryId} className="text-label text-text-secondary">
        {summary
          ? `${summary.text}${summary.noBudget ? ` ${pointsCopy.grant.noBudget}` : ""}`
          : pointsCopy.grant.limitsLoading}
      </p>
      <DialogField
        label={pointsCopy.grant.pointsLabel}
        icon="star"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={p.amount}
        onChange={(e) => p.onAmount(e.target.value)}
      />
      <DialogTextarea
        label={pointsCopy.grant.reasonLabel}
        rows={3}
        value={p.reason}
        aria-describedby={p.hintId}
        onChange={(e) => p.onReason(e.target.value)}
      />
      <div className="flex items-start justify-between gap-3 text-label text-text-secondary">
        <p id={p.hintId}>{pointsCopy.grant.reasonHint}</p>
        <span aria-hidden="true" className="shrink-0 tabular-nums">
          {pointsCopy.grant.counter(reasonLength(p.reason), REASON_MAX)}
        </span>
      </div>
    </EntityFormDialog>
  );
}

/** Opens for one member (null renders nothing); a new member remounts it with a fresh request id. */
export function GrantPointsDialog({
  member,
  api,
  onClose,
  onDone,
  onGone,
}: {
  member: MemberDto | null;
  api: PointsMemberApi;
  onClose: () => void;
  onDone: (entry: PointsHistoryItem) => void;
  onGone: () => void;
}) {
  if (!member) return null;
  return (
    <GrantInner
      key={member.id}
      member={member}
      api={api}
      onClose={onClose}
      onDone={onDone}
      onGone={onGone}
    />
  );
}

const newId = () => crypto.randomUUID();

function GrantInner({
  member,
  api,
  onClose,
  onDone,
  onGone,
}: {
  member: MemberDto;
  api: PointsMemberApi;
  onClose: () => void;
  onDone: (entry: PointsHistoryItem) => void;
  onGone: () => void;
}) {
  const gate = usePointsGate();
  const summaryId = useId();
  const hintId = useId();
  const [limits, setLimits] = useState<GrantLimits | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const requestId = useRef("");
  if (requestId.current === "") requestId.current = newId();
  const busy = useRef(false);
  const markOff = gate.markOff;

  useEffect(() => {
    let live = true;
    void api.limits().then((r) => {
      if (!live) return;
      if (r.ok) return setLimits(r.value);
      if (r.code === "points_off") {
        markOff();
        return onClose();
      }
      setError(apiErrorMessage(r.code));
    });
    return () => {
      live = false;
    };
    // eslint-free repo: opening is the only trigger
  }, [api]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current || limits === null) return;
    const draft = { amount, reason };
    const check = validateGrantForm(draft, limits);
    if (!check.ok) return setError(check.text);
    busy.current = true;
    setError(null);
    setSubmitting(true);
    const r = await api.grant(toGrantInput(draft, member.id, requestId.current));
    busy.current = false;
    setSubmitting(false);
    requestId.current = nextRequestId(requestId.current, submitOutcome(r), newId);
    if (r.ok) return onDone(r.value.entry);
    const action = grantErrorAction(r);
    if (action.kind === "points-off") {
      markOff();
      return onClose();
    }
    if (action.kind === "gone") return onGone();
    if (action.kind === "inline") {
      const left = action.remaining;
      if (left !== undefined) setLimits((l) => (l ? { ...l, remaining: left } : l));
      setError(action.text);
    }
  }

  return (
    <GrantPointsDialogView
      memberName={member.displayName}
      limits={limits}
      amount={amount}
      reason={reason}
      submitting={submitting}
      error={error}
      summaryId={summaryId}
      hintId={hintId}
      onAmount={setAmount}
      onReason={setReason}
      onClose={onClose}
      onSubmit={submit}
    />
  );
}
