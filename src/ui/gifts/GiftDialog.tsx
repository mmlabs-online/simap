"use client";

import { useEffect, useId, useReducer, useRef } from "react";
import { apiErrorMessage } from "../copy/api";
import { CookieIcon } from "../CookieIcon";
import { pointsCopy } from "../copy/points";
import { DialogField, DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import { usePointsGate } from "../points/points-gate";
import { useCookieCelebration } from "../points/CookieCelebrationProvider";
import type { PointsMemberApi } from "../points/points-member-api";
import { nextRequestId, submitOutcome } from "../points/request-id";
import { giftErrorAction } from "./gift-errors";
import {
  GIFT_MESSAGE_MAX,
  giftReducer,
  initialGift,
  messageLength,
  toGiftInput,
  validateGift,
  type GiftState,
} from "./gift-form";

const copy = pointsCopy.gift;

export type GiftRecipient = { id: string; displayName: string };

export type GiftDialogViewProps = {
  recipientName: string;
  state: GiftState;
  balanceId: string;
  hintId: string;
  confirmId: string;
  onAmount: (v: string) => void;
  onMessage: (v: string) => void;
  /** Back to the form from the confirm step, or close the dialog. */
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

/** The Gift dialog. Pure: state and handlers come from props. */
export function GiftDialogView(p: GiftDialogViewProps) {
  const s = p.state;
  const amountRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLParagraphElement>(null);
  const draft = validateGift(s.amount, s.message, null);
  const amount = draft.ok ? draft.amount : 0;
  const noBalance = s.spend !== null && s.spend <= 0;

  useEffect(() => {
    if (s.step === "confirm") confirmRef.current?.focus();
  }, [s.step]);

  const balanceLine =
    s.spend === null ? (
      copy.balanceLoading
    ) : noBalance ? (
      copy.noBalance
    ) : (
      <span className="inline-flex items-center gap-1">
        <CookieIcon className="shrink-0" />
        {copy.balance(s.spend)}
      </span>
    );

  if (s.step === "sent" && s.sent) {
    return (
      <EntityFormDialog
        open
        title={copy.title}
        subtitle={p.recipientName}
        submitLabel={copy.close}
        showCancel={false}
        onClose={p.onClose}
        onSubmit={(e) => {
          e.preventDefault();
          p.onClose();
        }}
      >
        <p role="status" className="text-label font-semibold text-text-primary">
          {copy.sent(s.sent.amount, p.recipientName)}
        </p>
        <p className="text-label text-text-secondary">{copy.balance(s.sent.spend)}</p>
      </EntityFormDialog>
    );
  }

  if (s.step === "confirm") {
    return (
      <EntityFormDialog
        open
        title={copy.title}
        subtitle={p.recipientName}
        submitLabel={s.locked ? copy.retry : copy.give(amount)}
        submittingLabel={copy.giving}
        cancelLabel={s.locked ? copy.close : copy.back}
        submitting={s.submitting}
        submitDescribedBy={p.confirmId}
        dismissible={!s.submitting}
        error={s.error}
        onClose={p.onClose}
        onSubmit={p.onSubmit}
      >
        <p
          id={p.confirmId}
          ref={confirmRef}
          tabIndex={-1}
          className="text-label font-semibold text-text-primary outline-none"
        >
          {copy.confirm(amount, p.recipientName)}
        </p>
        {draft.ok && draft.message !== null && (
          <p className="text-label text-text-secondary">“{draft.message}”</p>
        )}
      </EntityFormDialog>
    );
  }

  return (
    <EntityFormDialog
      open
      scrollable
      title={copy.title}
      subtitle={p.recipientName}
      submitLabel={copy.review}
      submitDisabled={s.spend === null || noBalance}
      submitDescribedBy={p.balanceId}
      initialFocusRef={amountRef}
      error={s.error}
      onClose={p.onClose}
      onSubmit={p.onSubmit}
    >
      <p id={p.balanceId} className="text-label text-text-secondary">
        {balanceLine}
      </p>
      <DialogField
        ref={amountRef}
        label={copy.amountLabel}
        icon="redeem"
        inputMode="numeric"
        autoComplete="off"
        value={s.amount}
        aria-describedby={`${p.hintId}-amount ${p.balanceId}`}
        aria-invalid={s.errorField === "amount" ? true : undefined}
        onChange={(e) => p.onAmount(e.target.value)}
      />
      <p id={`${p.hintId}-amount`} className="text-label text-text-secondary">
        {copy.amountHint}
      </p>
      <DialogTextarea
        label={copy.messageLabel}
        rows={2}
        value={s.message}
        aria-describedby={p.hintId}
        aria-invalid={s.errorField === "message" ? true : undefined}
        onChange={(e) => p.onMessage(e.target.value)}
      />
      <div className="flex items-start justify-between gap-3 text-label text-text-secondary">
        <p id={p.hintId}>{copy.messageHint(p.recipientName)}</p>
        <span aria-hidden="true" className="shrink-0 tabular-nums">
          {copy.counter(messageLength(s.message), GIFT_MESSAGE_MAX)}
        </span>
      </div>
    </EntityFormDialog>
  );
}

/** Opens for one recipient (null renders nothing); a new recipient remounts it with a fresh request id. */
export function GiftDialog({
  recipient,
  api,
  onClose,
}: {
  recipient: GiftRecipient | null;
  api: PointsMemberApi;
  onClose: () => void;
}) {
  if (!recipient) return null;
  return <GiftInner key={recipient.id} recipient={recipient} api={api} onClose={onClose} />;
}

const newId = () => crypto.randomUUID();

function GiftInner({
  recipient,
  api,
  onClose,
}: {
  recipient: GiftRecipient;
  api: PointsMemberApi;
  onClose: () => void;
}) {
  const gate = usePointsGate();
  const { balanceChanged } = useCookieCelebration();
  const balanceId = useId();
  const hintId = useId();
  const confirmId = useId();
  const [s, dispatch] = useReducer(giftReducer, initialGift);
  const requestId = useRef("");
  if (requestId.current === "") requestId.current = newId();
  const busy = useRef(false);
  const markOff = gate.markOff;

  useEffect(() => {
    let live = true;
    void api.me().then((r) => {
      if (!live) return;
      if (r.ok) return dispatch({ type: "balanceLoaded", spend: r.value.spend });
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

  async function send() {
    if (busy.current) return;
    const check = validateGift(s.amount, s.message, s.spend);
    if (!check.ok) {
      dispatch({ type: "error", text: check.text, field: check.field });
      dispatch({ type: "back" });
      return;
    }
    busy.current = true;
    dispatch({ type: "submit" });
    const r = await api.gift(toGiftInput(s.amount, s.message, recipient.id, requestId.current));
    busy.current = false;
    requestId.current = nextRequestId(requestId.current, submitOutcome(r), newId);
    if (r.ok) {
      dispatch({ type: "sendOk", amount: r.value.gift.amount, spend: r.value.spend });
      balanceChanged();
      return;
    }
    if (submitOutcome(r) === "unknown") {
      return dispatch({ type: "unknown", text: apiErrorMessage(r.code) });
    }
    const action = giftErrorAction(r, recipient.displayName);
    if (action.kind === "points-off") {
      markOff();
      return onClose();
    }
    dispatch({ type: "refused", text: action.text });
    if (action.refetch) {
      void api.me().then((m) => {
        if (m.ok) dispatch({ type: "balanceLoaded", spend: m.value.spend });
      });
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (s.step === "confirm") return void send();
    if (s.spend === null || s.spend <= 0) return;
    const check = validateGift(s.amount, s.message, s.spend);
    if (!check.ok) return dispatch({ type: "error", text: check.text, field: check.field });
    dispatch({ type: "review" });
  }

  return (
    <GiftDialogView
      recipientName={recipient.displayName}
      state={s}
      balanceId={balanceId}
      hintId={hintId}
      confirmId={confirmId}
      onAmount={(value) => dispatch({ type: "amount", value })}
      onMessage={(value) => dispatch({ type: "message", value })}
      onClose={() => {
        if (s.step === "confirm" && !s.locked) return dispatch({ type: "back" });
        onClose();
      }}
      onSubmit={submit}
    />
  );
}
