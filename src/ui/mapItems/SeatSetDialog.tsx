"use client";

import { useId, useRef, useState } from "react";
import type { MapItemDto } from "@/lib/map-items/types";
import {
  SEAT_SET_LIMITS,
  SEAT_SET_MODES,
  type SeatSetDto,
  type SeatSetMode,
} from "@/lib/seat-sets/types";
import { kitCopy } from "../copy/kit";
import { mapItemsCopy } from "../copy/mapItems";
import { DialogField, DialogSelect, EntityFormDialog } from "../EntityFormDialog";
import type { SeatSetsApi } from "./seat-sets-api";
import {
  formFromSet,
  newSeatSetForm,
  seatSetOptions,
  settleSeatSet,
  submitPlan,
  usesChair,
  usesDesk,
  withMode,
  type SeatSetForm,
} from "./seat-sets-state";

const copy = mapItemsCopy.seatSets;
const CAPTION = "text-label text-text-primary";

export type FieldError = { field: "name" | "deskKey" | "chairKey"; message: string };

export type SeatSetDialogViewProps = {
  /** `null` creates a set. */
  set: SeatSetDto | null;
  form: SeatSetForm;
  items: readonly MapItemDto[];
  fieldError: FieldError | null;
  error: string | null;
  submitting: boolean;
  nameRef?: React.RefObject<HTMLInputElement | null>;
  onChange: (form: SeatSetForm) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

function Message({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="text-caption text-danger">
      {message}
    </p>
  );
}

function ItemSelect({
  role,
  value,
  options,
  error,
  errorId,
  onChange,
}: {
  role: "desk" | "chair";
  value: string;
  options: { key: string; label: string }[];
  error: string | null;
  errorId: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <DialogSelect
        label={role === "desk" ? copy.fields.desk : copy.fields.chair}
        icon={role === "desk" ? "event_seat" : "chair"}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => onChange(e.target.value)}
      >
        {value === "" && <option value="">{copy.choose}</option>}
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </DialogSelect>
      {error && <Message id={errorId} message={error} />}
    </div>
  );
}

/** The create/edit form. Pure: form state and handlers come from props. */
export function SeatSetDialogView({
  set,
  form,
  items,
  fieldError,
  error,
  submitting,
  nameRef,
  onChange,
  onClose,
  onSubmit,
}: SeatSetDialogViewProps) {
  const id = useId();
  const msg = (field: FieldError["field"]) =>
    fieldError?.field === field ? fieldError.message : null;
  return (
    <EntityFormDialog
      open
      title={set ? copy.editTitle(set.name) : copy.createTitle}
      submitLabel={set ? kitCopy.save : copy.submitCreate}
      submitting={submitting}
      dismissible={!submitting}
      initialFocusRef={nameRef}
      error={error}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <div className="flex flex-col gap-1">
        <DialogField
          ref={nameRef}
          label={copy.fields.name}
          icon="category"
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
          maxLength={SEAT_SET_LIMITS.name}
          autoComplete="off"
          required
          aria-invalid={msg("name") ? true : undefined}
          aria-describedby={msg("name") ? `${id}-name` : undefined}
        />
        {msg("name") && <Message id={`${id}-name`} message={msg("name")!} />}
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className={CAPTION}>{copy.fields.mode}</legend>
        {SEAT_SET_MODES.map((mode: SeatSetMode) => (
          <label
            key={mode}
            className="flex min-h-control cursor-pointer items-center gap-2 text-label font-normal text-text-primary"
          >
            <input
              type="radio"
              name={`${id}-mode`}
              className="size-5 flex-none"
              checked={form.mode === mode}
              onChange={() => onChange(withMode(form, mode))}
            />
            {copy.modes[mode]}
          </label>
        ))}
      </fieldset>
      {usesDesk(form.mode) && (
        <ItemSelect
          role="desk"
          value={form.deskKey}
          options={seatSetOptions(items, "desk", set?.deskKey ?? null)}
          error={msg("deskKey")}
          errorId={`${id}-desk`}
          onChange={(deskKey) => onChange({ ...form, deskKey })}
        />
      )}
      {usesChair(form.mode) && (
        <ItemSelect
          role="chair"
          value={form.chairKey}
          options={seatSetOptions(items, "chair", set?.chairKey ?? null)}
          error={msg("chairKey")}
          errorId={`${id}-chair`}
          onChange={(chairKey) => onChange({ ...form, chairKey })}
        />
      )}
      {set && <p className="text-caption text-text-secondary">{copy.changeHint}</p>}
    </EntityFormDialog>
  );
}

/** Create (`set` null) or edit one seat set. Calls `onSaved` after a saved change. */
export function SeatSetDialog({
  api,
  set,
  sets,
  items,
  onClose,
  onSaved,
}: {
  api: SeatSetsApi;
  set: SeatSetDto | null;
  sets: readonly SeatSetDto[];
  items: readonly MapItemDto[];
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<SeatSetForm>(() =>
    set ? formFromSet(set) : newSeatSetForm(sets, items),
  );
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFieldError(null);
    setError(null);
    const plan = submitPlan(set, form);
    if (plan.kind === "invalid") return setFieldError({ field: plan.field, message: plan.message });
    if (plan.kind === "noop") return onClose();
    setSubmitting(true);
    const result =
      plan.kind === "create" ? await api.create(plan.body) : await api.patch(plan.id, plan.body);
    setSubmitting(false);
    const settled = settleSeatSet(result);
    if (settled.kind === "error") return setError(settled.message);
    onSaved(plan.kind === "create" ? plan.body.name : (plan.body.name ?? set!.name));
  }

  return (
    <SeatSetDialogView
      set={set}
      form={form}
      items={items}
      fieldError={fieldError}
      error={error}
      submitting={submitting}
      nameRef={nameRef}
      onChange={setForm}
      onClose={onClose}
      onSubmit={(e) => void submit(e)}
    />
  );
}
