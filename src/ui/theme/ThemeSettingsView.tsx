import { useId } from "react";
import { apiErrorMessage } from "../copy/api";
import { themeCopy } from "../copy/theme";
import { Button } from "../Button";
import { Card } from "../Card";
import { SeasonPreview } from "./SeasonPreview";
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

function Body({ state, onRetry, onSelect, onSave }: ThemeSettingsViewProps) {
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
  return <ReadyForm form={state.form} onSelect={onSelect} onSave={onSave} />;
}

function ReadyForm(props: { form: ThemeForm; onSelect: (v: string) => void; onSave: () => void }) {
  const { form } = props;
  const selectId = useId();
  const saving = form.status === "saving";
  return (
    <Card className="flex max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={selectId} className="text-label font-semibold text-text-primary">
          {themeCopy.seasonLabel}
        </label>
        <select
          id={selectId}
          value={form.draft ?? ""}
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
          {themeCopy.current(seasonName(form.saved))}
        </p>
        <p className="text-label text-text-secondary">{themeCopy.hint}</p>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-subtitle text-text-primary">{themeCopy.previewTitle}</h2>
        <SeasonPreview season={form.draft} />
      </section>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {form.status === "error" ? (
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(form.errorCode ?? "internal")}
          </p>
        ) : (
          <p role="status" className="text-label text-text-secondary">
            {form.status === "saved"
              ? form.saved === null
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
