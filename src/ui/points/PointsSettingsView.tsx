import { useId, type ReactNode } from "react";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { Button } from "../Button";
import { Card } from "../Card";
import {
  cutoffOptions,
  isDirty,
  musicPriceIsFree,
  validateForm,
  type BooleanKey,
  type NumberKey,
  type PointsForm,
} from "./points-state";

export type PointsViewState =
  | { status: "loading" }
  | { status: "error"; errorCode: string }
  | { status: "ready"; form: PointsForm };

export type PointsSettingsViewProps = {
  access: "ok" | "forbidden";
  state: PointsViewState;
  onRetry: () => void;
  onToggle: (key: BooleanKey, on: boolean) => void;
  onText: (key: NumberKey, text: string) => void;
  onCutoff: (minutes: number) => void;
  onSave: () => void;
  /** Rendered under the body, outside the settings form. Admins only. */
  footer?: ReactNode;
};

/** The Points settings page body. Pure: data and handlers come from props. */
export function PointsSettingsView(props: PointsSettingsViewProps) {
  return (
    <div className="page-content flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display text-text-primary">{pointsCopy.title}</h1>
        <p className="text-body text-text-secondary">{pointsCopy.lead}</p>
      </div>
      {props.access === "forbidden" ? (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {pointsCopy.noAccess}
          </p>
        </Card>
      ) : (
        <>
          <Body {...props} />
          {props.footer}
        </>
      )}
    </div>
  );
}

function Body(props: PointsSettingsViewProps) {
  const { state } = props;
  if (state.status === "loading") {
    return (
      <Card className="max-w-3xl p-6">
        <p aria-busy="true" className="text-label text-text-secondary">
          {pointsCopy.loading}
        </p>
      </Card>
    );
  }
  if (state.status === "error") {
    return (
      <Card className="flex max-w-3xl flex-col items-start gap-4 p-6">
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(state.errorCode)}
        </p>
        <Button variant="tonal" onClick={props.onRetry}>
          {pointsCopy.retry}
        </Button>
      </Card>
    );
  }
  return <ReadyForm {...props} form={state.form} />;
}

function ReadyForm(props: PointsSettingsViewProps & { form: PointsForm }) {
  const { form } = props;
  const d = form.draft;
  const saving = form.status === "saving";
  const errors = validateForm(d);
  const invalid = Object.keys(errors).length > 0;
  const cutoffId = useId();
  const cutoffHintId = useId();
  const kudosNoteId = useId();
  const musicNoteId = useId();

  const number = (
    key: NumberKey,
    copy: { label: ReactNode; hint?: string },
    describedBy?: string,
  ) => (
    <NumberField
      key={key}
      label={copy.label}
      hint={copy.hint}
      value={d[key]}
      error={errors[key]}
      disabled={saving}
      describedBy={describedBy}
      onChange={(text) => props.onText(key, text)}
    />
  );
  const musicPrice = (key: NumberKey, copy: { label: string; hint: string }) =>
    number(
      key,
      { label: copy.label, hint: musicPriceIsFree(d[key]) ? pointsCopy.music.free : copy.hint },
      musicNoteId,
    );
  const rule = (
    on: BooleanKey,
    points: NumberKey,
    copy: { label: string; hint: string },
  ): ReactNode => (
    <div key={on} className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-6">
      <div className="sm:flex-1">
        <Switch
          label={copy.label}
          hint={copy.hint}
          checked={d[on]}
          disabled={saving}
          onChange={(v) => props.onToggle(on, v)}
        />
      </div>
      <div className="sm:w-40">
        {number(points, {
          label: (
            <>
              <span className="sr-only">{copy.label} </span>
              {pointsCopy.rules.pointsLabel}
            </>
          ),
        })}
      </div>
    </div>
  );

  return (
    <Card className="max-w-3xl p-6">
      <form
        className="flex flex-col gap-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          props.onSave();
        }}
      >
        <Group title={pointsCopy.sections.master}>
          <Switch
            label={pointsCopy.master.label}
            hint={pointsCopy.master.hint}
            checked={d.enabled}
            disabled={saving}
            onChange={(v) => props.onToggle("enabled", v)}
          />
        </Group>
        <Group title={pointsCopy.sections.event}>
          <Switch
            label={pointsCopy.eventRanking.label}
            hint={pointsCopy.eventRanking.hint}
            checked={d.eventRankingOn}
            disabled={saving}
            onChange={(v) => props.onToggle("eventRankingOn", v)}
          />
        </Group>
        <Group title={pointsCopy.sections.rules}>
          {rule("checkinOn", "checkinPoints", pointsCopy.rules.checkinFirst)}
          {rule("checkinEarlyOn", "checkinEarlyPoints", pointsCopy.rules.checkinEarly)}
          {rule(
            "deviceReturnOnTimeOn",
            "deviceReturnOnTimePoints",
            pointsCopy.rules.deviceReturnOnTime,
          )}
          {rule("profileCompleteOn", "profileCompletePoints", pointsCopy.rules.profileComplete)}
        </Group>
        <Group title={pointsCopy.sections.cutoff}>
          <div className="flex flex-col gap-2">
            <label htmlFor={cutoffId} className="text-label font-semibold text-text-primary">
              {pointsCopy.cutoff.label}
            </label>
            <select
              id={cutoffId}
              value={d.checkinCutoffMinutes}
              disabled={saving}
              aria-describedby={cutoffHintId}
              onChange={(e) => props.onCutoff(Number(e.target.value))}
              className="min-h-control w-full max-w-xs cursor-pointer rounded-lg border border-border bg-surface px-3 text-label text-text-primary"
            >
              {cutoffOptions().map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p id={cutoffHintId} className="text-label text-text-secondary">
              {pointsCopy.cutoff.hint}
            </p>
          </div>
        </Group>
        <Group title={pointsCopy.sections.kudos}>
          <p id={kudosNoteId} className="text-label text-text-secondary">
            {pointsCopy.kudosNote}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {number("kudosPoints", pointsCopy.kudos.points, kudosNoteId)}
            {number("kudosWeeklyBudget", pointsCopy.kudos.weeklyBudget, kudosNoteId)}
            {number("kudosPairLimit", pointsCopy.kudos.pairLimit, kudosNoteId)}
          </div>
        </Group>
        <Group title={pointsCopy.sections.music}>
          <p id={musicNoteId} className="text-label text-text-secondary">
            {pointsCopy.music.note}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {musicPrice("musicUploadPrice", pointsCopy.music.upload)}
            {musicPrice("musicQueuePrice", pointsCopy.music.queue)}
            {musicPrice("musicSkipPrice", pointsCopy.music.skip)}
          </div>
        </Group>
        <Group title={pointsCopy.sections.limits}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {number("managerGrantCap", pointsCopy.limits.managerGrantCap)}
            {number("managerWeeklyBudget", pointsCopy.limits.managerWeeklyBudget)}
            {number("adminGrantCap", pointsCopy.limits.adminGrantCap)}
          </div>
        </Group>
        <div className="flex flex-wrap items-center justify-between gap-4">
          {form.status === "error" ? (
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(form.errorCode ?? "internal")}
            </p>
          ) : (
            <p role="status" className="text-label text-text-secondary">
              {form.status === "saved" ? pointsCopy.saved : ""}
            </p>
          )}
          <Button type="submit" disabled={!isDirty(form) || invalid || saving} aria-busy={saving}>
            {saving ? pointsCopy.saving : pointsCopy.save}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function Group(props: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="mb-1 text-subtitle text-text-primary">{props.title}</legend>
      {props.children}
    </fieldset>
  );
}

export function NumberField(props: {
  label: ReactNode;
  hint?: string;
  value: string;
  error: string | undefined;
  disabled: boolean;
  describedBy?: string;
  onChange: (text: string) => void;
}) {
  const id = useId();
  const hintId = useId();
  const errorId = useId();
  const described = [props.hint ? hintId : "", props.error ? errorId : "", props.describedBy ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-label font-semibold text-text-primary">
        {props.label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={props.value}
        disabled={props.disabled}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={described || undefined}
        onChange={(e) => props.onChange(e.target.value)}
        className="min-h-control w-full rounded-lg border border-border bg-surface px-3 text-label text-text-primary aria-invalid:border-danger"
      />
      {props.hint && (
        <p id={hintId} className="text-label text-text-secondary">
          {props.hint}
        </p>
      )}
      {props.error && (
        <p id={errorId} className="text-label font-semibold text-danger">
          {props.error}
        </p>
      )}
    </div>
  );
}

export function Switch(props: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  /** Ids of extra descriptions (the Gaming page's points-off hint). */
  describedBy?: string;
  onChange: (on: boolean) => void;
}) {
  const hintId = useId();
  return (
    <label className="flex min-h-control cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        disabled={props.disabled}
        aria-describedby={props.describedBy ? `${hintId} ${props.describedBy}` : hintId}
        onChange={(e) => props.onChange(e.target.checked)}
        className="relative inline-block h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-border bg-surface transition-colors checked:border-transparent checked:bg-workspace-action disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-text-secondary after:transition-transform checked:after:translate-x-5 checked:after:bg-surface"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-label text-text-primary">{props.label}</span>
        <span id={hintId} className="text-label text-text-secondary">
          {props.hint}
        </span>
      </span>
    </label>
  );
}
