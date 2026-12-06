"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import type { DeviceRole } from "@/lib/devices/types";
import type { SeatDto } from "@/lib/seats/types";
import { Button } from "../Button";
import { devicesCopy } from "../copy/devices";
import { portalCopy } from "../copy/portal";
import { NoteField } from "../devices/NoteField";
import { EntityFormDialog } from "../EntityFormDialog";
import { canLoadMore, selectedMember } from "../seats/member-picker";
import { MemberPickerFields } from "../seats/MemberPickerDialog";
import type { SeatsApi } from "../seats/seats-api";
import { useMemberPicker } from "../seats/useMemberPicker";
import { toBulkPlaceBody, toBulkReturnBody, toBulkTransferBody } from "./my-bulk";
import { useMySeats } from "./useMySeats";

const copy = portalCopy.devices.bulk;
const HINT = "text-caption text-text-secondary";
const RADIO_ROW =
  "flex min-h-control cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-label text-text-primary";

type PickerProps = Omit<
  ComponentProps<typeof MemberPickerFields>,
  "occupantId" | "occupantLabel" | "listLabel"
>;

/** Props only: what returning does, the note and the skip hint. */
export function BulkReturnBody({
  count,
  note,
  onNote,
}: {
  count: number;
  note: string;
  onNote: (v: string) => void;
}) {
  return (
    <>
      <p className="text-label text-text-primary">{copy.returnBody(count)}</p>
      <NoteField
        value={note}
        onChange={onNote}
        label={devicesCopy.giveBack.note}
        hint={devicesCopy.giveBack.noteHint}
      />
      <p className={HINT}>{copy.pendingSkip}</p>
    </>
  );
}

/** Props only: the recipient picker, note, expiry hint, skip hint and what happens next. */
export function BulkTransferFields({
  picker,
  selfId,
  note,
  recipientName,
  onNote,
}: {
  picker: PickerProps;
  selfId: string | null;
  note: string;
  recipientName: string | null;
  onNote: (v: string) => void;
}) {
  const nextId = useId();
  return (
    <>
      <div aria-describedby={nextId} className="flex flex-col gap-3">
        <MemberPickerFields
          {...picker}
          occupantId={selfId}
          occupantLabel={devicesCopy.transfer.ownerSuffix}
          listLabel={devicesCopy.transfer.recipients}
        />
      </div>
      <NoteField
        value={note}
        onChange={onNote}
        label={devicesCopy.transfer.note}
        hint={devicesCopy.transfer.noteHint}
      />
      <p className={HINT}>{devicesCopy.transfer.expiryHint}</p>
      <p className={HINT}>{copy.pendingSkip}</p>
      <p id={nextId} className={HINT}>
        {recipientName === null ? copy.transferNextBefore : copy.transferNextAfter(recipientName)}
      </p>
    </>
  );
}

/** Props only: "In my inventory" or one of my seats, then the role once a seat is chosen. */
export function BulkPlaceFields({
  seats,
  target,
  role,
  onTarget,
  onRole,
}: {
  seats: { status: "loading" | "error" | "ready"; seats: SeatDto[]; onRetry: () => void };
  /** `undefined`: nothing chosen. `null`: my inventory. A string: a seat id. */
  target: string | null | undefined;
  role: DeviceRole;
  onTarget: (target: string | null) => void;
  onRole: (role: DeviceRole) => void;
}) {
  const name = useId();
  return (
    <>
      <div
        role="radiogroup"
        aria-label={copy.target}
        aria-busy={seats.status === "loading"}
        className="flex max-h-[35dvh] flex-col gap-1 overflow-y-auto"
      >
        <label className={RADIO_ROW}>
          <input
            type="radio"
            className="size-5 flex-none"
            name={name}
            checked={target === null}
            onChange={() => onTarget(null)}
          />
          {portalCopy.devices.inMyInventory}
        </label>
        {seats.seats.map((s) => (
          <label key={s.id} className={RADIO_ROW}>
            <input
              type="radio"
              className="size-5 flex-none"
              name={name}
              value={s.id}
              checked={target === s.id}
              onChange={() => onTarget(s.id)}
            />
            <span className="min-w-0">
              {copy.seatOption(s.roomCode, s.code)}
              {s.devices.some((d) => d.role === "primary") && (
                <span className="text-text-secondary"> ({devicesCopy.place.hasPrimary})</span>
              )}
            </span>
          </label>
        ))}
        {seats.status === "loading" && <p className={HINT}>{devicesCopy.place.seatsLoading}</p>}
        {seats.status === "ready" && seats.seats.length === 0 && (
          <p className={HINT}>{copy.noSeats}</p>
        )}
        {seats.status === "error" && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-label font-semibold text-danger"
          >
            {devicesCopy.place.seatsError}
            <Button variant="outlined" size="sm" onClick={seats.onRetry}>
              {devicesCopy.retry}
            </Button>
          </div>
        )}
      </div>
      {typeof target === "string" && (
        <>
          <div
            role="radiogroup"
            aria-label={devicesCopy.place.role}
            className="flex flex-col gap-1"
          >
            {(["secondary", "primary"] as const).map((r) => (
              <label
                key={r}
                className="flex min-h-control cursor-pointer items-center gap-3 text-label text-text-primary"
              >
                <input
                  type="radio"
                  className="size-5 flex-none"
                  name={`${name}-role`}
                  value={r}
                  checked={role === r}
                  onChange={() => onRole(r)}
                />
                {devicesCopy.roles[r]}
              </label>
            ))}
          </div>
          <p className={HINT}>{copy.primaryHint}</p>
        </>
      )}
    </>
  );
}

type Common = {
  count: number;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
};

/** Return the selected devices to the org inventory. Mounted only while open. */
export function BulkReturnDialog({
  count,
  submitting,
  error,
  onClose,
  onSubmit,
}: Common & { onSubmit: (note: string | null) => void }) {
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  return (
    <EntityFormDialog
      open
      title={copy.returnTitle(count)}
      submitLabel={copy.returnSubmit(count)}
      submitting={submitting}
      dismissible={!submitting}
      error={formError ?? error}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        const plan = toBulkReturnBody(note);
        if (plan.kind === "invalid") return setFormError(plan.message);
        setFormError(null);
        onSubmit(plan.note);
      }}
    >
      <BulkReturnBody count={count} note={note} onNote={setNote} />
    </EntityFormDialog>
  );
}

/** Transfer the selected devices to one member. Mounted only while open. */
export function BulkTransferDialog({
  count,
  selfId,
  seatsApi,
  reloadToken,
  submitting,
  error,
  onClose,
  onSubmit,
}: Common & {
  selfId: string | null;
  seatsApi: SeatsApi;
  reloadToken: number;
  onSubmit: (value: { toMemberId: string; note: string | null }) => void;
}) {
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const picker = useMemberPicker(seatsApi.activeMembers, reloadToken);
  const member = selectedMember(picker.state, selfId);
  return (
    <EntityFormDialog
      open
      title={copy.transferTitle(count)}
      submitLabel={copy.transferSubmit(count)}
      submitting={submitting}
      dismissible={!submitting}
      error={formError ?? error}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        const plan = toBulkTransferBody(note, member?.id ?? null);
        if (plan.kind === "invalid") return setFormError(plan.message);
        setFormError(null);
        onSubmit({ toMemberId: plan.toMemberId, note: plan.note });
      }}
    >
      <BulkTransferFields
        picker={{
          state: picker.state,
          query: picker.query,
          canMore: canLoadMore(picker.state),
          onQuery: picker.setQuery,
          onSelect: picker.select,
          onMore: () => void picker.loadMore(),
          onRetry: picker.retry,
        }}
        selfId={selfId}
        note={note}
        recipientName={member?.displayName ?? null}
        onNote={setNote}
      />
    </EntityFormDialog>
  );
}

/** Place or move the selected devices at one of my seats, or back to my inventory. Mounted only while open. */
export function BulkPlaceDialog({
  count,
  apiFetch,
  seatsApi,
  reloadToken,
  submitting,
  error,
  onClose,
  onSubmit,
}: Common & {
  apiFetch: ApiFetch;
  seatsApi: SeatsApi;
  reloadToken: number;
  onSubmit: (value: { seatId: string | null; role?: DeviceRole }) => void;
}) {
  const seats = useMySeats(apiFetch, seatsApi);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [role, setRole] = useState<DeviceRole>("secondary");
  const [formError, setFormError] = useState<string | null>(null);
  const { reload } = seats;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reloadToken > 0) void reload();
  }, [reloadToken, reload]);
  // A chosen seat that is no longer in the list counts as no choice.
  const target =
    typeof chosen === "string" && !seats.seats.some((s) => s.id === chosen) ? undefined : chosen;
  return (
    <EntityFormDialog
      open
      title={copy.placeTitle(count)}
      submitLabel={copy.placeSubmit(count)}
      submitting={submitting}
      dismissible={!submitting}
      error={formError ?? error}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        const plan = toBulkPlaceBody(target, role);
        if (plan.kind === "invalid") return setFormError(plan.message);
        setFormError(null);
        onSubmit(
          plan.role === undefined
            ? { seatId: plan.seatId }
            : { seatId: plan.seatId, role: plan.role },
        );
      }}
    >
      <BulkPlaceFields
        seats={{ status: seats.status, seats: seats.seats, onRetry: () => void seats.reload() }}
        target={target}
        role={role}
        onTarget={(t) => {
          setChosen(t);
          setRole("secondary");
        }}
        onRole={setRole}
      />
    </EntityFormDialog>
  );
}
