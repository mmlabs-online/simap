"use client";

import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import type { MemberDto } from "@/lib/members/types";
import type { PointsBalanceDto, PointsHistoryItem } from "@/lib/points/history";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { useLoaded } from "../characters/useLoaded";
import { Pill } from "../Chip";
import { EntityFormDialog } from "../EntityFormDialog";
import { HistoryList, type HistoryListProps } from "./HistoryList";
import { PointsCard } from "./PointsCard";
import { Switch } from "./PointsSettingsView";
import { ReverseRowPanel } from "./ReverseRowPanel";
import { reverseErrorAction } from "./points-errors";
import { usePointsGate } from "./points-gate";
import type { PointsMemberApi } from "./points-member-api";
import { nextRequestId, submitOutcome } from "./request-id";
import { usePointsHistory } from "./usePointsHistory";

export type MemberPointsDialogViewProps = {
  /** `admin`: balance, full history and Reverse. `manager`: only the grants this Manager made (OQ-144). */
  mode: "admin" | "manager";
  memberName: string;
  /** Admin: false shows the Deactivated pill. */
  active: boolean | null;
  balance: PointsBalanceDto | null;
  balanceError: string | null;
  /** Admin: the Top Hoa Hậu switch (D253); null while unknown. */
  earnersHidden?: {
    checked: boolean;
    saving: boolean;
    errorCode: string | null;
    onChange: (hidden: boolean) => void;
  } | null;
  history: HistoryListProps;
  /** Set while the reverse step is open. */
  reverse: { item: PointsHistoryItem; reason: string; onReason: (v: string) => void } | null;
  error: string | null;
  submitting: boolean;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  hintId: string;
  /** Close, or Back while the reverse step is open. */
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

/** The member points dialog body. Pure: state and handlers come from props. */
export function MemberPointsDialogView(p: MemberPointsDialogViewProps) {
  const admin = p.mode === "admin";
  return (
    <EntityFormDialog
      open
      wide
      scrollable
      title={
        admin
          ? pointsCopy.memberView.adminTitle(p.memberName)
          : pointsCopy.memberView.managerTitle(p.memberName)
      }
      submitLabel={p.reverse ? pointsCopy.reverse.submit : pointsCopy.memberView.close}
      submittingLabel={pointsCopy.reverse.submitting}
      cancelLabel={pointsCopy.reverse.back}
      showCancel={p.reverse !== null}
      submitting={p.submitting}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={p.onSubmit}
    >
      {p.reverse ? (
        <>
          <h3
            ref={p.headingRef}
            tabIndex={-1}
            className="text-label font-semibold text-text-primary outline-none"
          >
            {pointsCopy.reverse.heading}
          </h3>
          <ReverseRowPanel
            memberName={p.memberName}
            item={p.reverse.item}
            reason={p.reverse.reason}
            onReason={p.reverse.onReason}
            hintId={p.hintId}
          />
        </>
      ) : (
        <>
          {admin && p.active === false && (
            <div>
              <Pill tone="neutral" label={pointsCopy.memberView.deactivated} />
            </div>
          )}
          {admin && p.balance && <PointsCard balance={p.balance} />}
          {admin && p.balanceError !== null && (
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(p.balanceError)}
            </p>
          )}
          {admin && p.earnersHidden && (
            <div className="flex flex-col gap-1">
              <Switch
                label={pointsCopy.memberView.earnersHidden}
                hint={pointsCopy.memberView.earnersHiddenHint}
                checked={p.earnersHidden.checked}
                disabled={p.earnersHidden.saving}
                onChange={p.earnersHidden.onChange}
              />
              {p.earnersHidden.errorCode !== null && (
                <p role="alert" className="text-label font-semibold text-danger">
                  {apiErrorMessage(p.earnersHidden.errorCode)}
                </p>
              )}
            </div>
          )}
          <h3
            ref={p.headingRef}
            tabIndex={-1}
            className="text-label font-semibold text-text-primary outline-none"
          >
            {pointsCopy.memberView.historyHeading}
          </h3>
          {!admin && (
            <p className="text-label text-text-secondary">{pointsCopy.memberView.managerLead}</p>
          )}
          <HistoryList {...p.history} />
        </>
      )}
    </EntityFormDialog>
  );
}

/** Opens for one member (null renders nothing). */
export function MemberPointsDialog({
  member,
  mode,
  api,
  onClose,
  onGone,
}: {
  member: MemberDto | null;
  mode: "admin" | "manager";
  api: PointsMemberApi;
  onClose: () => void;
  onGone: () => void;
}) {
  if (!member) return null;
  return (
    <MemberPointsInner
      key={member.id}
      member={member}
      mode={mode}
      api={api}
      onClose={onClose}
      onGone={onGone}
    />
  );
}

const newId = () => crypto.randomUUID();

function MemberPointsInner({
  member,
  mode,
  api,
  onClose,
  onGone,
}: {
  member: MemberDto;
  mode: "admin" | "manager";
  api: PointsMemberApi;
  onClose: () => void;
  onGone: () => void;
}) {
  const admin = mode === "admin";
  const gate = usePointsGate();
  const hintId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<{ item: PointsHistoryItem } | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  /** The value saved in this dialog; null until a save, then it wins over the loaded one. */
  const [hiddenSaved, setHiddenSaved] = useState<boolean | null>(null);
  const [hiddenSaving, setHiddenSaving] = useState(false);
  const [hiddenError, setHiddenError] = useState<string | null>(null);
  const requestId = useRef("");
  const busy = useRef(false);
  const focusHeading = useRef(false);

  const loadBalance = useCallback(
    async () => (admin ? api.adminMember(member.id) : { ok: false as const, code: "none" }),
    [api, admin, member.id],
  );
  const balance = useLoaded(loadBalance);
  const loadHistory = useCallback(
    (before?: string) =>
      admin ? api.adminHistory(member.id, before) : api.granted(member.id, before),
    [api, admin, member.id],
  );
  const history = usePointsHistory<PointsHistoryItem>(loadHistory);

  const markOff = gate.markOff;
  const codes = [admin ? balance.errorCode : null, history.errorCode, history.moreErrorCode];
  const off = codes.includes("points_off");
  const gone = codes.includes("not_found");
  useEffect(() => {
    if (off) {
      markOff();
      onClose();
    } else if (gone) onGone();
  }, [off, gone]);

  useEffect(() => {
    if (focusHeading.current) {
      focusHeading.current = false;
      headingRef.current?.focus();
    }
  }, [step]);

  async function saveHidden(next: boolean) {
    if (hiddenSaving) return;
    setHiddenSaving(true);
    setHiddenError(null);
    const r = await api.setEarnersHidden(member.id, next);
    setHiddenSaving(false);
    if (r.ok) return setHiddenSaved(r.value);
    if (r.code === "points_off") {
      markOff();
      return onClose();
    }
    if (r.code === "not_found") return onGone();
    setHiddenError(r.code);
  }
  const hidden = hiddenSaved ?? balance.data?.earnersHidden;

  function back() {
    focusHeading.current = true;
    setError(null);
    setStep(null);
  }

  function openReverse(item: PointsHistoryItem) {
    requestId.current = newId();
    focusHeading.current = true;
    setNotice("");
    setReason("");
    setError(null);
    setStep({ item });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!step) return onClose();
    if (busy.current) return;
    if (reason.trim() === "") return setError(pointsCopy.grant.reasonRequired);
    busy.current = true;
    setError(null);
    setSubmitting(true);
    const r = await api.reverse({
      ledgerId: step.item.id,
      reason: reason.normalize("NFC").trim(),
      requestId: requestId.current,
    });
    busy.current = false;
    setSubmitting(false);
    requestId.current = nextRequestId(requestId.current, submitOutcome(r), newId);
    if (r.ok) {
      setNotice(pointsCopy.memberView.reversedNotice);
      back();
      void history.reload();
      void balance.reload();
      return;
    }
    const action = reverseErrorAction(r);
    if (action.kind === "points-off") {
      markOff();
      return onClose();
    }
    if (action.kind === "reload") {
      back();
      setError(action.text);
      void history.reload();
      void balance.reload();
      return;
    }
    if (action.kind === "inline") setError(action.text);
  }

  return (
    <MemberPointsDialogView
      mode={mode}
      memberName={member.displayName}
      active={admin ? (balance.data?.member.active ?? null) : null}
      balance={admin ? balance.data : null}
      balanceError={admin && balance.status === "error" ? balance.errorCode : null}
      earnersHidden={
        admin && hidden !== undefined
          ? {
              checked: hidden,
              saving: hiddenSaving,
              errorCode: hiddenError,
              onChange: (next) => void saveHidden(next),
            }
          : null
      }
      history={{
        items: history.items,
        status: history.status,
        errorCode: history.errorCode,
        moreErrorCode: history.moreErrorCode,
        hasMore: history.hasMore,
        loadingMore: history.loadingMore,
        onLoadMore: () => void history.loadMore(),
        onRetry: () => void history.reload(),
        onReverse: admin ? openReverse : undefined,
        emptyText: admin ? pointsCopy.history.empty : pointsCopy.memberView.managerEmpty,
        liveText:
          notice !== ""
            ? notice
            : history.status === "ready" && history.items.length > 0
              ? pointsCopy.history.showing(history.items.length)
              : "",
      }}
      reverse={step ? { item: step.item, reason, onReason: setReason } : null}
      error={error}
      submitting={submitting}
      headingRef={headingRef}
      hintId={hintId}
      onClose={step ? back : onClose}
      onSubmit={submit}
    />
  );
}
