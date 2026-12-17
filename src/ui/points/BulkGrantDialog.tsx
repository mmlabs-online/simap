"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { BulkGrantReport } from "@/lib/points/bulk-grant";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { DialogField, DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import {
  bulkConfirm,
  bulkResultView,
  createBulkSubmitter,
  toBulkGrantBody,
  type BulkResultView,
  type BulkTarget,
} from "./bulk-grant-form";
import {
  REASON_MAX,
  limitsSummary,
  reasonLength,
  validateGrantForm,
  type GrantLimits,
} from "./grant-form";
import { bulkGrantErrorAction } from "./points-errors";
import { usePointsGate } from "./points-gate";
import type { PointsMemberApi } from "./points-member-api";

/** What the dialog gives to; `names` are the display names known on the page (for the skipped list). */
export type BulkDialogTarget = ({ mode: "ids"; ids: string[] } | { mode: "all" }) & {
  names: ReadonlyMap<string, string>;
};

export type BulkGrantDialogViewProps = {
  mode: "ids" | "all";
  limits: GrantLimits | null;
  /** Recipient count; null while it loads (all mode). */
  count: number | null;
  amount: string;
  reason: string;
  submitting: boolean;
  error: string | null;
  result: BulkResultView | null;
  summaryId: string;
  hintId: string;
  confirmId: string;
  onAmount: (v: string) => void;
  onReason: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

/** The bulk grant form and its result. Pure: state and handlers come from props. */
export function BulkGrantDialogView(p: BulkGrantDialogViewProps) {
  const all = p.mode === "all";
  const title = all ? pointsCopy.bulk.titleAll : pointsCopy.bulk.titleSelected;
  if (p.result) {
    return (
      <EntityFormDialog
        open
        title={title}
        submitLabel={pointsCopy.bulk.close}
        showCancel={false}
        onClose={p.onClose}
        onSubmit={p.onSubmit}
      >
        <div role="status" className="flex flex-col gap-2 text-label text-text-primary">
          <p>{pointsCopy.bulk.resultGranted(p.result.granted, Number(p.amount.trim()))}</p>
          {p.result.rows.length > 0 && (
            <>
              <p className="font-semibold">
                {pointsCopy.bulk.skippedHeading(p.result.rows.length + p.result.more)}
              </p>
              <ul className="flex flex-col gap-1 text-text-secondary">
                {p.result.rows.map((r) => (
                  <li key={r.id}>
                    {r.name}: {r.reason}
                  </li>
                ))}
                {p.result.more > 0 && <li>{pointsCopy.bulk.more(p.result.more)}</li>}
              </ul>
            </>
          )}
        </div>
      </EntityFormDialog>
    );
  }
  const summary = p.limits ? limitsSummary(p.limits) : null;
  const confirm = bulkConfirm({ amount: p.amount, reason: p.reason }, p.count, p.mode);
  return (
    <EntityFormDialog
      open
      title={title}
      submitLabel={pointsCopy.bulk.submit}
      submittingLabel={pointsCopy.bulk.submitting}
      submitting={p.submitting}
      submitDisabled={p.limits === null || p.count === null || p.count === 0}
      submitDescribedBy={p.confirmId}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={p.onSubmit}
    >
      {all && <p className="text-label text-text-secondary">{pointsCopy.bulk.allNote}</p>}
      <p id={p.summaryId} className="text-label text-text-secondary">
        {summary ? summary.text : pointsCopy.grant.limitsLoading}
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
      <p id={p.confirmId} aria-live="polite" className="text-label font-semibold text-text-primary">
        {p.count === null ? pointsCopy.bulk.countLoading : (confirm ?? "")}
      </p>
    </EntityFormDialog>
  );
}

/** Opens for a target (null renders nothing); each open remounts it with a fresh request id. */
export function BulkGrantDialog({
  target,
  api,
  onClose,
  onFinish,
}: {
  target: BulkDialogTarget | null;
  api: PointsMemberApi;
  onClose: () => void;
  onFinish: (report: BulkGrantReport, amount: number) => void;
}) {
  if (!target) return null;
  return <BulkInner target={target} api={api} onClose={onClose} onFinish={onFinish} />;
}

const newId = () => crypto.randomUUID();

function BulkInner({
  target,
  api,
  onClose,
  onFinish,
}: {
  target: BulkDialogTarget;
  api: PointsMemberApi;
  onClose: () => void;
  onFinish: (report: BulkGrantReport, amount: number) => void;
}) {
  const gate = usePointsGate();
  const summaryId = useId();
  const hintId = useId();
  const confirmId = useId();
  const [limits, setLimits] = useState<GrantLimits | null>(null);
  const [recipients, setRecipients] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ report: BulkGrantReport; amount: number } | null>(null);
  const markOff = gate.markOff;
  const submitter = useRef<ReturnType<typeof createBulkSubmitter> | null>(null);
  if (submitter.current === null) {
    submitter.current = createBulkSubmitter({ send: api.bulkGrant, newId });
  }
  const count = target.mode === "ids" ? target.ids.length : recipients;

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
    if (target.mode === "all") {
      void api.bulkGrantPreview().then((r) => {
        if (!live) return;
        if (r.ok) return setRecipients(r.value.recipients);
        if (r.code === "points_off") {
          markOff();
          return onClose();
        }
        setError(apiErrorMessage(r.code));
      });
    }
    return () => {
      live = false;
    };
    // opening is the only trigger
  }, [api]);

  const view = useMemo(
    () => (done ? bulkResultView(done.report, (id) => target.names.get(id)) : null),
    [done, target],
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (done) return onFinish(done.report, done.amount);
    if (limits === null || count === null || count === 0) return;
    const draft = { amount, reason };
    const check = validateGrantForm(draft, limits);
    if (!check.ok) return setError(check.text);
    const to: BulkTarget =
      target.mode === "ids" ? { mode: "ids", ids: target.ids } : { mode: "all" };
    setError(null);
    setSubmitting(true);
    const r = await submitter.current?.submit((id) => toBulkGrantBody(draft, to, id));
    if (r === null || r === undefined) return;
    setSubmitting(false);
    if (r.ok) return setDone({ report: r.value, amount: check.amount });
    const action = bulkGrantErrorAction(r);
    if (action.kind === "points-off") {
      markOff();
      return onClose();
    }
    if (action.kind === "inline") setError(action.text);
  }

  return (
    <BulkGrantDialogView
      mode={target.mode}
      limits={limits}
      count={count}
      amount={amount}
      reason={reason}
      submitting={submitting}
      error={error}
      result={view}
      summaryId={summaryId}
      hintId={hintId}
      confirmId={confirmId}
      onAmount={setAmount}
      onReason={setReason}
      onClose={done ? () => onFinish(done.report, done.amount) : onClose}
      onSubmit={submit}
    />
  );
}
