"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "../Button";
import type { Mission } from "@/lib/points/missions";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { useApiFetch } from "../auth/api-fetch-context";
import { missionsCopy } from "../copy/missions";
import { DialogField, DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import type { GrantLimits } from "../points/grant-form";
import { formatPoints } from "../points/history-format";
import { usePointsGate } from "../points/points-gate";
import { createPointsMemberApi } from "../points/points-member-api";
import {
  DESCRIPTION_MAX,
  descriptionLength,
  draftFrom,
  firstErrorField,
  toEditBody,
  validateMissionDraft,
  type MissionDraft,
} from "./mission-form";
import { createMissionsApi } from "./missions-api";
import { formErrorAction, type FormField } from "./missions-errors";

export type FieldErrors = Partial<Record<FormField, string>>;

export type MissionFormDialogViewProps = {
  /** The mission being edited; undefined creates one. */
  mission?: Mission;
  draft: MissionDraft;
  /** Per-field errors; `general` is the line under the form. */
  errors: FieldErrors;
  general: string | null;
  limits: GrantLimits | null;
  /** The due date's `min`: the UTC+7 day, or an older due date the mission already has. */
  minDate: string;
  submitting: boolean;
  /** Set on each refused submit: the field to focus. `seq` makes a repeat of the same field fire again. */
  focus?: { field: FormField; seq: number } | null;
  /** The limits request failed (not points off): show this with a retry. */
  limitsFailed?: boolean;
  onRetryLimits?: () => void;
  onChange: (field: keyof MissionDraft, value: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
};

function FieldError({ id, text }: { id: string; text: string | undefined }) {
  return text ? (
    <p id={id} className="-mt-1 text-label text-danger">
      {text}
    </p>
  ) : null;
}

/** The create and edit form. Pure: state and handlers come from props. */
export function MissionFormDialogView(p: MissionFormDialogViewProps) {
  const ids = {
    title: useId(),
    description: useId(),
    link: useId(),
    reward: useId(),
    max: useId(),
    due: useId(),
    cap: useId(),
  };
  const refs = {
    title: useRef<HTMLInputElement>(null),
    description: useRef<HTMLTextAreaElement>(null),
    link: useRef<HTMLInputElement>(null),
    reward: useRef<HTMLInputElement>(null),
    maxClaimants: useRef<HTMLInputElement>(null),
    dueDate: useRef<HTMLInputElement>(null),
  };
  const focus = p.focus ?? null;
  useEffect(() => {
    if (focus) refs[focus.field].current?.focus();
    // only a new request moves focus
  }, [focus?.seq]);
  const f = missionsCopy.form;
  const editing = p.mission !== undefined;
  const invalid = (k: FormField) => (p.errors[k] ? true : undefined);
  return (
    <EntityFormDialog
      open
      scrollable
      title={editing ? f.editTitle : f.createTitle}
      submitLabel={editing ? f.save : f.create}
      submittingLabel={editing ? f.saving : f.creating}
      submitting={p.submitting}
      dismissible={!p.submitting}
      submitDisabled={p.limits === null}
      error={p.general}
      onClose={p.onClose}
      onSubmit={p.onSubmit}
    >
      {p.limitsFailed && (
        <div className="flex flex-wrap items-center gap-2 text-label text-danger" role="alert">
          <span className="min-w-0 break-words">{f.limitsFailed}</span>
          <Button variant="outlined" onClick={p.onRetryLimits}>
            {f.limitsRetry}
          </Button>
        </div>
      )}
      <DialogField
        label={f.titleLabel}
        icon="flag"
        type="text"
        autoComplete="off"
        value={p.draft.title}
        ref={refs.title}
        aria-invalid={invalid("title")}
        aria-describedby={p.errors.title ? ids.title : undefined}
        onChange={(e) => p.onChange("title", e.target.value)}
      />
      <FieldError id={ids.title} text={p.errors.title} />
      <DialogTextarea
        label={f.descriptionLabel}
        rows={4}
        value={p.draft.description}
        ref={refs.description}
        aria-invalid={invalid("description")}
        aria-describedby={p.errors.description ? ids.description : undefined}
        onChange={(e) => p.onChange("description", e.target.value)}
      />
      <div className="flex items-start justify-between gap-3 text-label text-text-secondary">
        <FieldError id={ids.description} text={p.errors.description} />
        <span aria-hidden="true" className="ml-auto shrink-0 tabular-nums">
          {f.counter(descriptionLength(p.draft.description), DESCRIPTION_MAX)}
        </span>
      </div>
      <DialogField
        label={f.linkLabel}
        icon="open_in_new"
        type="text"
        inputMode="url"
        autoComplete="off"
        value={p.draft.link}
        ref={refs.link}
        aria-invalid={invalid("link")}
        aria-describedby={`${ids.link}-hint${p.errors.link ? ` ${ids.link}` : ""}`}
        onChange={(e) => p.onChange("link", e.target.value)}
      />
      <p id={`${ids.link}-hint`} className="-mt-1 text-label text-text-secondary">
        {f.linkHint}
      </p>
      <FieldError id={ids.link} text={p.errors.link} />
      <DialogField
        label={f.rewardLabel}
        icon="star"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={p.draft.reward}
        ref={refs.reward}
        aria-invalid={invalid("reward")}
        aria-describedby={`${ids.cap}${p.errors.reward ? ` ${ids.reward}` : ""}`}
        onChange={(e) => p.onChange("reward", e.target.value)}
      />
      <p id={ids.cap} className="-mt-1 text-label text-text-secondary">
        {p.limits ? f.capLine(formatPoints(p.limits.perGrantCap)) : f.capLoading}
        {editing ? ` ${f.editRewardHint}` : ""}
      </p>
      <FieldError id={ids.reward} text={p.errors.reward} />
      <DialogField
        label={f.maxLabel}
        icon="group"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={p.draft.maxClaimants}
        ref={refs.maxClaimants}
        aria-invalid={invalid("maxClaimants")}
        aria-describedby={`${ids.max}-hint${p.errors.maxClaimants ? ` ${ids.max}` : ""}`}
        onChange={(e) => p.onChange("maxClaimants", e.target.value)}
      />
      <p id={`${ids.max}-hint`} className="-mt-1 text-label text-text-secondary">
        {f.maxHint}
      </p>
      <FieldError id={ids.max} text={p.errors.maxClaimants} />
      <DialogField
        label={f.dueLabel}
        icon="event"
        type="date"
        min={p.minDate}
        value={p.draft.dueDate}
        ref={refs.dueDate}
        aria-invalid={invalid("dueDate")}
        aria-describedby={`${ids.due}-hint${p.errors.dueDate ? ` ${ids.due}` : ""}`}
        onChange={(e) => p.onChange("dueDate", e.target.value)}
      />
      <p id={`${ids.due}-hint`} className="-mt-1 text-label text-text-secondary">
        {f.dueHint}
      </p>
      <FieldError id={ids.due} text={p.errors.dueDate} />
    </EntityFormDialog>
  );
}

/**
 * Create (no mission) or edit. Mount it only while open and key it by the mission id, so each open starts with
 * fresh fields. `onDone` receives the announcement; `onReload` runs when the mission is gone or closed.
 */
export function MissionFormDialog({
  mission,
  onClose,
  onDone,
  onReload,
}: {
  mission?: Mission;
  onClose: () => void;
  onDone: (announce: string) => void;
  onReload: (text: string) => void;
}) {
  const apiFetch = useApiFetch();
  const gate = usePointsGate();
  const api = useMemo(() => createMissionsApi(apiFetch), [apiFetch]);
  const [draft, setDraft] = useState(() => draftFrom(mission));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [limits, setLimits] = useState<GrantLimits | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [focus, setFocus] = useState<{ field: FormField; seq: number } | null>(null);
  const [limitsFailed, setLimitsFailed] = useState(false);
  const [limitsTry, setLimitsTry] = useState(0);
  const busy = useRef(false);
  const markOff = gate.markOff;
  const today = workDateUtc7(new Date());

  useEffect(() => {
    let live = true;
    void createPointsMemberApi(apiFetch)
      .limits()
      .then((r) => {
        if (!live) return;
        if (r.ok) {
          setLimitsFailed(false);
          return setLimits(r.value);
        }
        if (r.code === "points_off") {
          markOff();
          return onClose();
        }
        setLimitsFailed(true);
      });
    return () => {
      live = false;
    };
    // opening is the only trigger
  }, [apiFetch, limitsTry]);

  function fail(errs: FieldErrors) {
    setErrors(errs);
    const field = firstErrorField(errs);
    if (field) setFocus((f) => ({ field, seq: (f?.seq ?? 0) + 1 }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current || limits === null) return;
    const check = validateMissionDraft(draft, limits, today, mission);
    if (!check.ok) {
      setGeneral(null);
      return fail({ [check.field]: check.text });
    }
    const edit = mission ? toEditBody(check.body, mission) : null;
    if (mission && edit && Object.keys(edit).length === 0) return onClose();
    busy.current = true;
    setErrors({});
    setGeneral(null);
    setSubmitting(true);
    const r = mission && edit ? await api.edit(mission.id, edit) : await api.create(check.body);
    busy.current = false;
    setSubmitting(false);
    if (r.ok) return onDone(mission ? missionsCopy.manage.saved : missionsCopy.manage.created);
    const action = formErrorAction(r);
    if (action.kind === "points-off") {
      markOff();
      return onClose();
    }
    if (action.kind === "reload") return onReload(action.text);
    if (action.field) fail({ [action.field]: action.text });
    else setGeneral(action.text);
  }

  return (
    <MissionFormDialogView
      mission={mission}
      draft={draft}
      errors={errors}
      general={general}
      limits={limits}
      minDate={mission?.dueDate && mission.dueDate < today ? mission.dueDate : today}
      submitting={submitting}
      focus={focus}
      limitsFailed={limitsFailed}
      onRetryLimits={() => {
        setLimitsFailed(false);
        setLimitsTry((n) => n + 1);
      }}
      onChange={(field, value) => setDraft((d) => ({ ...d, [field]: value }))}
      onClose={onClose}
      onSubmit={submit}
    />
  );
}
