"use client";

import { useMemo, useRef, useState } from "react";
import type { Mission } from "@/lib/points/missions";
import { useApiFetch } from "../auth/api-fetch-context";
import { missionsCopy } from "../copy/missions";
import { EntityFormDialog } from "../EntityFormDialog";
import { usePointsGate } from "../points/points-gate";
import { createMissionsApi } from "./missions-api";
import { closeErrorAction } from "./missions-errors";

export type CloseMissionDialogViewProps = {
  title: string;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

/** The confirm body. Pure. */
export function CloseMissionDialogView(p: CloseMissionDialogViewProps) {
  return (
    <EntityFormDialog
      open
      title={missionsCopy.closeDialog.title}
      submitLabel={missionsCopy.closeDialog.submit}
      submittingLabel={missionsCopy.closeDialog.submitting}
      submitting={p.submitting}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={p.onSubmit}
    >
      <p className="break-words text-body text-text-primary">
        {missionsCopy.closeDialog.body(p.title)}
      </p>
    </EntityFormDialog>
  );
}

/** Close confirm. Mount it only while open for one mission. Close is idempotent on the server. */
export function CloseMissionDialog({
  mission,
  onClose,
  onDone,
  onReload,
}: {
  mission: Mission;
  onClose: () => void;
  onDone: (announce: string) => void;
  onReload: (text: string) => void;
}) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const markOff = usePointsGate().markOff;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setSubmitting(true);
    const r = await api.close(mission.id);
    busy.current = false;
    setSubmitting(false);
    if (r.ok) return onDone(missionsCopy.manage.closed);
    const action = closeErrorAction(r);
    if (action.kind === "points-off") {
      markOff();
      return onClose();
    }
    if (action.kind === "reload") return onReload(action.text);
    setError(action.text);
  }

  return (
    <CloseMissionDialogView
      title={mission.title}
      submitting={submitting}
      error={error}
      onClose={onClose}
      onSubmit={submit}
    />
  );
}
