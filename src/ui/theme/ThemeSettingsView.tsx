import { useId } from "react";
import { apiErrorMessage } from "../copy/api";
import { effectCopy, themeCopy } from "../copy/theme";
import { Button } from "../Button";
import { Card } from "../Card";
import { SeasonPreview } from "./SeasonPreview";
import { seasonEffects, type EffectKey, type Season } from "@/lib/season";
import { isDirty, seasonName, seasonOptions, type ThemeForm } from "./theme-state";

export type ThemeViewState =
  | { status: "loading" }
  | { status: "error"; errorCode: string }
  | { status: "ready"; form: ThemeForm };

export type ThemeSettingsViewProps = {
  access: "ok" | "forbidden";
  state: ThemeViewState;
  onRetry: () => void;
  onSelect: (value: string) => void;
  onToggleEffect: (key: EffectKey, on: boolean) => void;
  onSave: () => void;
};

/** The Theme page body. Pure: data and handlers come from props. */
export function ThemeSettingsView(props: ThemeSettingsViewProps) {
  return (
    <div className="page-content flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display text-text-primary">{themeCopy.title}</h1>
        <p className="text-body text-text-secondary">{themeCopy.lead}</p>
      </div>
      {props.access === "forbidden" ? (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {themeCopy.noAccess}
          </p>
        </Card>
      ) : (
        <Body {...props} />
      )}
    </div>
  );
}

function Body({ state, onRetry, onSelect, onToggleEffect, onSave }: ThemeSettingsViewProps) {
  if (state.status === "loading") {
    return (
      <Card className="max-w-3xl p-6">
        <p aria-busy="true" className="text-label text-text-secondary">
          {themeCopy.loading}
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
        <Button variant="tonal" onClick={onRetry}>
          {themeCopy.retry}
        </Button>
      </Card>
    );
  }
  return (
    <ReadyForm
      form={state.form}
      onSelect={onSelect}
      onToggleEffect={onToggleEffect}
      onSave={onSave}
    />
  );
}

function ReadyForm(props: {
  form: ThemeForm;
  onSelect: (v: string) => void;
  onToggleEffect: (key: EffectKey, on: boolean) => void;
  onSave: () => void;
}) {
  const { form } = props;
  const selectId = useId();
  const saving = form.status === "saving";
  const effects = seasonEffects(form.draft.season);
  const season = form.draft.season;
  return (
    <Card className="flex max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={selectId} className="text-label font-semibold text-text-primary">
          {themeCopy.seasonLabel}
        </label>
        <select
          id={selectId}
          value={form.draft.season ?? ""}
          disabled={saving}
          onChange={(e) => props.onSelect(e.target.value)}
          className="min-h-control w-full max-w-xs cursor-pointer rounded-lg border border-border bg-surface px-3 text-label text-text-primary"
        >
          {seasonOptions().map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <p className="text-label text-text-secondary">
          {themeCopy.current(seasonName(form.saved.season))}
        </p>
        <p className="text-label text-text-secondary">{themeCopy.hint}</p>
      </div>
      {season !== null && effects.length > 0 && (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="text-label font-semibold text-text-primary">
            {themeCopy.effectsLabel}
          </legend>
          <p className="text-label text-text-secondary">{themeCopy.effectsHint}</p>
          {effects.map((k) => (
            <EffectSwitch
              key={k}
              season={season}
              effect={k}
              checked={form.draft.effects.includes(k)}
              disabled={saving}
              onChange={(on) => props.onToggleEffect(k, on)}
            />
          ))}
        </fieldset>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="text-subtitle text-text-primary">{themeCopy.previewTitle}</h2>
        <SeasonPreview season={form.draft.season} />
      </section>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {form.status === "error" ? (
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(form.errorCode ?? "internal")}
          </p>
        ) : (
          <p role="status" className="text-label text-text-secondary">
            {form.status === "saved"
              ? form.saved.season === null
                ? themeCopy.savedOff
                : themeCopy.savedOn
              : ""}
          </p>
        )}
        <Button disabled={!isDirty(form) || saving} aria-busy={saving} onClick={props.onSave}>
          {saving ? themeCopy.saving : themeCopy.save}
        </Button>
      </div>
    </Card>
  );
}

function EffectSwitch(props: {
  season: Season;
  effect: EffectKey;
  checked: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  const hintId = useId();
  const copy = effectCopy(props.season, props.effect);
  return (
    <label className="flex min-h-control cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        disabled={props.disabled}
        aria-describedby={hintId}
        onChange={(e) => props.onChange(e.target.checked)}
        className="relative inline-block h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-border bg-surface transition-colors checked:border-transparent checked:bg-workspace-action disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-text-secondary after:transition-transform checked:after:translate-x-5 checked:after:bg-surface"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-label text-text-primary">{copy.label}</span>
        <span id={hintId} className="text-label text-text-secondary">
          {copy.hint}
        </span>
      </span>
    </label>
  );
}
