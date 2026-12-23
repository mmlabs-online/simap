"use client";

import { useMemo, useRef, useState } from "react";
import type { EventHold } from "@/lib/points/event-hold";
import { useApiFetch } from "../auth/api-fetch-context";
import { Button } from "../Button";
import { Card } from "../Card";
import { useLoaded } from "../characters/useLoaded";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { EntityFormDialog } from "../EntityFormDialog";
import { createEventHoldApi } from "./event-hold-api";

const copy = pointsCopy.eventHold;
const HELD_DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "numeric",
  month: "short",
  year: "numeric",
});

export type EventHoldState =
  | { status: "loading" }
  | { status: "error"; errorCode: string }
  | { status: "ready"; hold: EventHold | null };

/** The Admin card. Pure: data and handlers come from props. One button, chosen by the state. */
export function EventHoldCardView(p: {
  state: EventHoldState;
  /** The last Hold found no member with cookies. */
  nobody: boolean;
  onRetry: () => void;
  onHold: () => void;
  onReturn: (holdId: string) => void;
}) {
  const { state } = p;
  return (
    <Card className="flex max-w-3xl flex-col items-start gap-3 p-6">
      <h2 className="text-subtitle text-text-primary">{copy.title}</h2>
      <p className="text-label text-text-secondary">{copy.lead}</p>
      {state.status === "loading" && (
        <p aria-busy="true" className="text-label text-text-secondary">
          {pointsCopy.loading}
        </p>
      )}
      {state.status === "error" && (
        <>
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(state.errorCode)}
          </p>
          <Button variant="tonal" onClick={p.onRetry}>
            {pointsCopy.retry}
          </Button>
        </>
      )}
      {state.status === "ready" && (
        <>
          <p role="status" className="text-label text-text-primary">
            {state.hold
              ? copy.held(HELD_DATE.format(new Date(state.hold.heldAt)), state.hold.members)
              : p.nobody
                ? copy.nobody
                : copy.notHeld}
          </p>
          {state.hold ? (
            <Button onClick={() => p.onReturn(state.hold!.id)}>{copy.returnButton}</Button>
          ) : (
            <Button onClick={p.onHold}>{copy.holdButton}</Button>
          )}
        </>
      )}
    </Card>
  );
}

/** The confirmation before either action. */
export function EventHoldDialog(p: {
  kind: "hold" | "return";
  error: string | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const c = p.kind === "hold" ? copy.holdDialog : copy.returnDialog;
  return (
    <EntityFormDialog
      open
      title={c.title}
      submitLabel={c.submit}
      submitting={p.submitting}
      submittingLabel={c.submitting}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onSubmit();
      }}
    >
      <p className="text-label text-text-primary">{c.body}</p>
    </EntityFormDialog>
  );
}

/** `id`: the request id of a hold (one per opened dialog, kept for retries in it), or the hold to return. */
type Open = { kind: "hold" | "return"; id: string };

export function EventHoldCard() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createEventHoldApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [nobody, setNobody] = useState(false);
  const busy = useRef(false);

  const show = (next: Open) => {
    setError(null);
    setNobody(false);
    setOpen(next);
  };

  const submit = async () => {
    if (!open || busy.current) return;
    busy.current = true;
    setSubmitting(true);
    setError(null);
    const r = await (open.kind === "hold" ? api.hold(open.id) : api.giveBack(open.id));
    busy.current = false;
    setSubmitting(false);
    // `not_allowed`: another hold is open, so the reloaded card shows it.
    if (r.ok || r.code === "not_allowed") {
      setNobody(r.ok && open.kind === "hold" && r.value.hold === null);
      setOpen(null);
      await loaded.reload();
    } else {
      setError(apiErrorMessage(r.code));
    }
  };

  return (
    <>
      <EventHoldCardView
        state={
          loaded.status === "ready"
            ? { status: "ready", hold: loaded.data!.hold }
            : loaded.status === "error"
              ? { status: "error", errorCode: loaded.errorCode ?? "internal" }
              : { status: "loading" }
        }
        nobody={nobody}
        onRetry={() => void loaded.reload()}
        onHold={() => show({ kind: "hold", id: crypto.randomUUID() })}
        onReturn={(holdId) => show({ kind: "return", id: holdId })}
      />
      {open && (
        <EventHoldDialog
          kind={open.kind}
          error={error}
          submitting={submitting}
          onClose={() => setOpen(null)}
          onSubmit={() => void submit()}
        />
      )}
    </>
  );
}
