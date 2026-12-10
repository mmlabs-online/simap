"use client";

import { useEffect, useId, useReducer, useRef } from "react";
import type { KudosBudgetDto } from "@/lib/points/kudos";
import { apiErrorMessage } from "../copy/api";
import { CookieIcon } from "../CookieIcon";
import { kudosCopy } from "../copy/kudos";
import { DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import { usePointsGate } from "../points/points-gate";
import { nextRequestId, submitOutcome } from "../points/request-id";
import type { KudosApi } from "./kudos-api";
import { kudosErrorAction } from "./kudos-errors";
import {
  REASON_MAX,
  budgetSummary,
  initialThanks,
  reasonLength,
  thanksReducer,
  toKudosInput,
  validateThanks,
} from "./thanks-form";

export type ThanksRecipient = { id: string; displayName: string };

export type ThanksDialogViewProps = {
  recipientName: string;
  budget: KudosBudgetDto | null;
  reason: string;
  submitting: boolean;
  sent: boolean;
  error: string | null;
  summaryId: string;
  hintId: string;
  onReason: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

/** The Thanks form. Pure: state and handlers come from props. */
export function ThanksDialogView(p: ThanksDialogViewProps) {
  const summary = p.budget ? budgetSummary(p.budget) : null;
  return (
    <EntityFormDialog
      open
      title={kudosCopy.title}
      subtitle={p.recipientName}
      submitLabel={p.sent ? kudosCopy.close : kudosCopy.submit}
      submittingLabel={kudosCopy.submitting}
      submitting={p.submitting}
      showCancel={!p.sent}
      submitDisabled={!p.sent && (p.budget === null || summary?.noBudget === true)}
      submitDescribedBy={p.summaryId}
      error={p.error}
      onClose={p.onClose}
      onSubmit={
        p.sent
          ? (e) => {
              e.preventDefault();
              p.onClose();
            }
          : p.onSubmit
      }
    >
      {p.sent && (
        <p role="status" className="text-label font-semibold text-text-primary">
          {kudosCopy.sent(p.recipientName)}
        </p>
      )}
      <p id={p.summaryId} className="text-label text-text-secondary">
        {summary ? (
          <>
            <span>{summary.text}</span>{" "}
            <span className="inline-flex items-center gap-1">
              <CookieIcon className="shrink-0" />
              {kudosCopy.earns(p.recipientName, p.budget?.points ?? 0)}
            </span>{" "}
            <span>{kudosCopy.resets}</span>
            {summary.noBudget && !p.sent && (
              <>
                {" "}
                <span>{kudosCopy.noBudget}</span>
              </>
            )}
          </>
        ) : (
          kudosCopy.budgetLoading
        )}
      </p>
      {!p.sent && (
        <>
          <DialogTextarea
            label={kudosCopy.reasonLabel}
            rows={3}
            value={p.reason}
            aria-describedby={p.hintId}
            onChange={(e) => p.onReason(e.target.value)}
          />
          <div className="flex items-start justify-between gap-3 text-label text-text-secondary">
            <p id={p.hintId}>{kudosCopy.reasonHint(p.recipientName)}</p>
            <span aria-hidden="true" className="shrink-0 tabular-nums">
              {kudosCopy.counter(reasonLength(p.reason), REASON_MAX)}
            </span>
          </div>
        </>
      )}
    </EntityFormDialog>
  );
}

/** Opens for one recipient (null renders nothing); a new recipient remounts it with a fresh request id. */
export function ThanksDialog({
  recipient,
  api,
  onClose,
}: {
  recipient: ThanksRecipient | null;
  api: KudosApi;
  onClose: () => void;
}) {
  if (!recipient) return null;
  return <ThanksInner key={recipient.id} recipient={recipient} api={api} onClose={onClose} />;
}

const newId = () => crypto.randomUUID();

function ThanksInner({
  recipient,
  api,
  onClose,
}: {
  recipient: ThanksRecipient;
  api: KudosApi;
  onClose: () => void;
}) {
  const gate = usePointsGate();
  const summaryId = useId();
  const hintId = useId();
  const [s, dispatch] = useReducer(thanksReducer, initialThanks);
  const requestId = useRef("");
  if (requestId.current === "") requestId.current = newId();
  const busy = useRef(false);
  const markOff = gate.markOff;

  useEffect(() => {
    let live = true;
    void api.budget().then((r) => {
      if (!live) return;
      if (r.ok) return dispatch({ type: "budgetLoaded", budget: r.value });
      if (r.code === "points_off") {
        markOff();
        return onClose();
      }
      dispatch({ type: "error", text: apiErrorMessage(r.code) });
    });
    return () => {
      live = false;
    };
    // opening is the only trigger
  }, [api]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current || s.budget === null) return;
    const check = validateThanks(s.reason);
    if (!check.ok) return dispatch({ type: "error", text: check.text });
    busy.current = true;
    dispatch({ type: "submit" });
    const r = await api.send(toKudosInput(s.reason, recipient.id, requestId.current));
    busy.current = false;
    requestId.current = nextRequestId(requestId.current, submitOutcome(r), newId);
    if (r.ok) return dispatch({ type: "sendOk", budget: r.value.budget });
    const action = kudosErrorAction(r, recipient.displayName);
    if (action.kind === "points-off") {
      markOff();
      return onClose();
    }
    dispatch({
      type: "refused",
      text: action.text,
      ...(action.remaining !== undefined ? { remaining: action.remaining } : {}),
    });
  }

  return (
    <ThanksDialogView
      recipientName={recipient.displayName}
      budget={s.budget}
      reason={s.reason}
      submitting={s.submitting}
      sent={s.sent}
      error={s.error}
      summaryId={summaryId}
      hintId={hintId}
      onReason={(value) => dispatch({ type: "reason", value })}
      onClose={onClose}
      onSubmit={submit}
    />
  );
}
