"use client";

import { useRef, useState } from "react";
import { devicesCopy } from "../copy/devices";
import { EntityFormDialog } from "../EntityFormDialog";
import { canLoadMore, selectedMember } from "../seats/member-picker";
import { MemberPickerFields } from "../seats/MemberPickerDialog";
import type { SeatsApi } from "../seats/seats-api";
import { useMemberPicker } from "../seats/useMemberPicker";
import { AssignDeviceFields } from "./AssignDeviceDialog";
import {
  emptyAssignForm,
  expiryMin,
  todayNow,
  toAssignBody,
  type AssignForm,
} from "./assign-device";
import type { AssignValue } from "@/lib/devices/types";

const copy = devicesCopy.bulk;

/** Props only: the take-back or delete confirmation. */
export function BulkConfirmBody({ kind, count }: { kind: "take_back" | "delete"; count: number }) {
  return (
    <div className="flex flex-col gap-1 text-label text-text-primary">
      <p>{kind === "delete" ? copy.deleteBody(count) : copy.takeBackBody(count)}</p>
      <p className="text-text-secondary">{copy.skipHint}</p>
    </div>
  );
}

/** Assign the selected devices to one member (DEV-07 rules). Mounted only while open. */
export function BulkAssignDialog({
  count,
  seatsApi,
  reloadToken,
  error,
  submitting,
  onClose,
  onSubmit,
}: {
  count: number;
  seatsApi: SeatsApi;
  /** Bumped by the owner when the member list is stale. */
  reloadToken: number;
  error: string | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (value: AssignValue) => void;
}) {
  const [today] = useState(todayNow);
  const [form, setForm] = useState<AssignForm>(emptyAssignForm());
  const [formError, setFormError] = useState<string | null>(null);
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  const picker = useMemberPicker(seatsApi.activeMembers, reloadToken);

  function focusDate() {
    const el = fieldsetRef.current?.querySelector("input[type=date]");
    if (el instanceof HTMLElement) el.focus();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const plan = toAssignBody(form, selectedMember(picker.state, null)?.id ?? null, today);
    if (plan.kind === "invalid") return setFormError(plan.message);
    onSubmit(plan.body);
  }

  return (
    <EntityFormDialog
      open
      title={copy.assignTitle(count)}
      submitLabel={copy.assignSubmit(count)}
      submitting={submitting}
      dismissible={!submitting}
      error={formError ?? error}
      onClose={onClose}
      onSubmit={submit}
    >
      <AssignDeviceFields
        mode="assign"
        picker={
          <MemberPickerFields
            state={picker.state}
            query={picker.query}
            occupantId={null}
            canMore={canLoadMore(picker.state)}
            onQuery={picker.setQuery}
            onSelect={picker.select}
            onMore={() => void picker.loadMore()}
            onRetry={picker.retry}
          />
        }
        form={form}
        min={expiryMin("assign", null, today)}
        fieldsetRef={fieldsetRef}
        onNote={(note) => setForm((f) => ({ ...f, note }))}
        onNoExpiry={(noExpiry) => {
          setForm((f) => ({ ...f, noExpiry, expiresOn: noExpiry ? "" : f.expiresOn }));
          if (!noExpiry) setTimeout(focusDate, 0);
        }}
        onDate={(expiresOn) => setForm((f) => ({ ...f, expiresOn }))}
      />
    </EntityFormDialog>
  );
}

/** Confirmation for bulk take back or delete. Mounted only while open. */
export function BulkConfirmDialog({
  kind,
  count,
  submitting,
  error,
  onClose,
  onSubmit,
}: {
  kind: "take_back" | "delete";
  count: number;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <EntityFormDialog
      open
      title={kind === "delete" ? copy.deleteTitle(count) : copy.takeBackTitle(count)}
      submitLabel={kind === "delete" ? copy.deleteSubmit(count) : copy.takeBackSubmit(count)}
      submitting={submitting}
      dismissible={!submitting}
      error={error}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <BulkConfirmBody kind={kind} count={count} />
    </EntityFormDialog>
  );
}
