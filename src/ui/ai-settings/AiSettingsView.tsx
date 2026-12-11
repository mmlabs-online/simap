import { useId } from "react";
import { AI_PROVIDERS, type AiProvider } from "@/lib/ai-settings";
import { apiErrorMessage } from "../copy/api";
import { aiSettingsCopy as copy } from "../copy/ai-settings";
import { Button } from "../Button";
import { Card } from "../Card";
import { EntityFormDialog } from "../EntityFormDialog";
import { FilledInput } from "../FilledInput";
import {
  canLoadModels,
  canSave,
  canTest,
  isBusy,
  keyUsable,
  modelOptions,
  type AiForm,
} from "./ai-settings-state";

export type AiViewState =
  | { status: "loading" }
  | { status: "error"; errorCode: string }
  | { status: "ready"; form: AiForm };

export type AiSettingsViewProps = {
  access: "ok" | "forbidden";
  state: AiViewState;
  onRetry: () => void;
  onProvider: (p: AiProvider) => void;
  onModel: (m: string) => void;
  onKey: (k: string) => void;
  onKeyBlur: (toButton: boolean) => void;
  onLoadModels: () => void;
  onTest: () => void;
  onSave: () => void;
  onAskRemove: (open: boolean) => void;
  onRemove: () => void;
};

/** True when focus moves to a button (duck-typed so it also runs without a DOM). */
export const isButton = (target: unknown): boolean =>
  (target as { tagName?: string } | null)?.tagName === "BUTTON";

/** Mouse press on an action button must not blur the key field (Safari/Firefox on macOS give no relatedTarget). */
export const keepFocus = (e: { preventDefault: () => void }): void => e.preventDefault();

/** The AI settings page body. Pure: data and handlers come from props. */

export function AiSettingsView(props: AiSettingsViewProps) {
  return (
    <div className="page-content flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display text-text-primary">{copy.title}</h1>
        <p className="text-body text-text-secondary">{copy.lead}</p>
      </div>
      {props.access === "forbidden" ? (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {copy.noAccess}
          </p>
        </Card>
      ) : (
        <Body {...props} />
      )}
    </div>
  );
}

function Body(props: AiSettingsViewProps) {
  const { state } = props;
  if (state.status === "loading") {
    return (
      <Card className="max-w-3xl p-6">
        <p aria-busy="true" className="text-label text-text-secondary">
          {copy.loading}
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
          {copy.retry}
        </Button>
      </Card>
    );
  }
  return <ReadyForm form={state.form} {...props} />;
}

function ReadyForm(props: AiSettingsViewProps & { form: AiForm }) {
  const { form } = props;
  const providerId = useId();
  const modelId = useId();
  const keyId = useId();
  const busy = isBusy(form);
  const m = form.models;
  const modelsNote =
    m.errorCode !== null
      ? copy.modelsFallback(apiErrorMessage(m.errorCode))
      : m.source === "provider"
        ? copy.modelsProvider
        : m.reason
          ? copy.modelsFallback(apiErrorMessage(m.reason))
          : copy.modelsCurated;
  const s = form.saved;
  const statusText = s.needs_reentry
    ? copy.status.needsReentry
    : s.configured
      ? copy.status.on
      : copy.status.off;
  const selectClass =
    "min-h-control w-full max-w-xs cursor-pointer rounded-lg border border-border bg-surface px-3 text-label text-text-primary";
  const hasRow = s.provider !== null;
  return (
    <Card className="flex max-w-3xl flex-col gap-6 p-6">
      <p className="text-label text-text-primary">
        <span className="font-semibold">{copy.status.label}: </span>
        <span role="status">{statusText}</span>
        {s.needs_reentry ? ` (${copy.status.off})` : ""}
      </p>
      <div className="flex flex-col gap-2">
        <label htmlFor={providerId} className="text-label font-semibold text-text-primary">
          {copy.providerLabel}
        </label>
        <select
          id={providerId}
          value={form.provider}
          disabled={busy}
          onChange={(e) => props.onProvider(e.target.value as AiProvider)}
          className={selectClass}
        >
          {AI_PROVIDERS.map((p) => (
            <option key={p} value={p}>
              {copy.providers[p]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={modelId} className="text-label font-semibold text-text-primary">
          {copy.modelLabel}
        </label>
        <select
          id={modelId}
          value={form.model}
          disabled={busy}
          onChange={(e) => props.onModel(e.target.value)}
          className={selectClass}
        >
          {modelOptions(form).map((o) => (
            <option key={o.id} value={o.id}>
              {o.label === o.id ? o.id : `${o.label} (${o.id})`}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="tonal"
            disabled={!canLoadModels(form)}
            aria-busy={m.status === "loading"}
            onMouseDown={keepFocus}
            onClick={props.onLoadModels}
          >
            {m.status === "loading" ? copy.loadingModels : copy.loadModels}
          </Button>
          <p className="text-label text-text-secondary">{modelsNote}</p>
        </div>
      </div>
      <p className="text-label text-text-primary">
        <span className="font-semibold">{copy.savedKeyLabel}: </span>
        {s.last4 ? copy.savedKey(s.last4) : copy.noKey}
      </p>
      <div className="flex flex-col gap-2">
        <label htmlFor={keyId} className="text-label font-semibold text-text-primary">
          {copy.keyLabel}
        </label>
        <FilledInput
          id={keyId}
          icon="lock"
          type="password"
          name="ai-provider-secret"
          autoComplete="new-password"
          data-1p-ignore
          data-lpignore="true"
          value={form.apiKey}
          disabled={busy}
          onChange={(e) => props.onKey(e.target.value)}
          onBlur={(e) => props.onKeyBlur(isButton(e.relatedTarget))}
        />
        <p className="text-label text-text-secondary">{copy.keyHint}</p>
        {!keyUsable(form) && <p className="text-label text-text-secondary">{copy.noUsableKey}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="tonal"
          disabled={!canTest(form)}
          aria-busy={form.test.status === "testing"}
          onMouseDown={keepFocus}
          onClick={props.onTest}
        >
          {copy.test}
        </Button>
        <p role="status" aria-live="polite" className="text-label text-text-secondary">
          {form.test.status === "testing"
            ? copy.testing
            : form.test.status === "ok"
              ? copy.testOk
              : ""}
        </p>
        {form.test.status === "error" && (
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(form.test.code ?? "internal")}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {form.status === "error" ? (
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(form.errorCode ?? "internal")}
          </p>
        ) : (
          <p role="status" className="text-label text-text-secondary">
            {form.status === "saved" ? copy.saved : form.status === "removed" ? copy.removed : ""}
          </p>
        )}
        <div className="flex gap-3">
          {hasRow && (
            <Button variant="danger" disabled={busy} onClick={() => props.onAskRemove(true)}>
              {copy.remove}
            </Button>
          )}
          <Button
            disabled={!canSave(form)}
            aria-busy={form.status === "saving"}
            onMouseDown={keepFocus}
            onClick={props.onSave}
          >
            {form.status === "saving" ? copy.saving : copy.save}
          </Button>
        </div>
      </div>
      {form.confirmRemove && (
        <EntityFormDialog
          open
          title={copy.confirmRemove.title}
          submitLabel={copy.confirmRemove.submit}
          submitting={form.status === "removing"}
          submittingLabel={copy.confirmRemove.submitting}
          dismissible={form.status !== "removing"}
          error={null}
          onClose={() => props.onAskRemove(false)}
          onSubmit={(e) => {
            e.preventDefault();
            props.onRemove();
          }}
        >
          <p className="text-label text-text-primary">{copy.confirmRemove.body}</p>
        </EntityFormDialog>
      )}
    </Card>
  );
}
