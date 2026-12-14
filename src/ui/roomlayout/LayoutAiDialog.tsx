"use client";

import { useEffect, useRef } from "react";
import {
  isBusy,
  promptLength,
  promptOk,
  reloadable,
  sizeFieldError,
  sizeMinOf,
  type AiDialogState,
  type AiErrorKey,
} from "@/lib/layout-editor/ai-dialog";
import { AI_PROMPT_MAX } from "@/lib/layout-ai/api";
import type { AiProvider } from "@/lib/ai-settings";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import { PLAN_IMAGE_TYPES } from "@/lib/validate/plan-image";
import { Button } from "../Button";
import { layoutAiCopy, providerName } from "../copy/layout-ai";
import { DialogCheckbox, DialogField, DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import { LayoutAiResult } from "./LayoutAiResult";
import type { LayoutAiActions } from "./useLayoutAiRun";

const copy = layoutAiCopy;
const NOTE = "text-label font-normal text-text-secondary";
const SETTINGS_ERRORS: readonly AiErrorKey[] = [
  "key_invalid",
  "not_configured",
  "invalid_model",
  "image_unsupported",
];

type Props = {
  s: AiDialogState;
  waitPhase: 0 | 1 | 2;
  actions: LayoutAiActions;
  onReload: () => void;
  onSettings: () => void;
  /** The org AI provider, for the privacy line. */
  provider?: AiProvider | null;
  /** Blob URL of the room's floor plan image, once loaded. */
  imagePreviewUrl?: string | null;
  /** Uploads a floor plan image (the editor's own upload path); absent for non-Admins. */
  onUploadPlan?: (file: File) => void;
  uploadBusy?: boolean;
  uploadError?: string | null;
};

function statusText(s: AiDialogState, waitPhase: 0 | 1 | 2): string {
  if (s.step === "sizing") return copy.prompt.checking;
  if (s.step === "confirming") return copy.size.confirming;
  if (s.step === "drawing") return copy.ready.waiting[waitPhase];
  if (s.step === "result") return copy.result.showing(s.active + 1, s.options.length);
  return "";
}

/** The "Generate with AI" dialog: one `EntityFormDialog` for every step. Model text is rendered as text only. */
export function LayoutAiDialog({
  s,
  waitPhase,
  actions,
  onReload,
  onSettings,
  provider = null,
  imagePreviewUrl = null,
  onUploadPlan,
  uploadBusy = false,
  uploadError = null,
}: Props) {
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const widthRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savedRef = useRef<HTMLParagraphElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const busy = isBusy(s);
  const { step, error } = s;

  useEffect(() => {
    if (!s.open) return;
    if (step === "prompt") promptRef.current?.focus();
    else if (step === "size") widthRef.current?.focus();
    else if (error) alertRef.current?.focus();
    else if (step === "ready") savedRef.current?.focus();
    else if (step === "result") headingRef.current?.focus();
  }, [s.open, step, error]);

  const min = s.room ? sizeMinOf(s.room) : { w: 1, h: 1 };
  const fieldError = (field: "w" | "h") => {
    const e = sizeFieldError(s.size[field], min[field]);
    return e ? copy.size.fieldErrors[e] : null;
  };
  const wErr = step === "size" ? fieldError("w") : null;
  const hErr = step === "size" ? fieldError("h") : null;
  const count = promptLength(s.prompt);
  const atLimit = count >= AI_PROMPT_MAX;

  const submitLabel =
    step === "prompt" || step === "sizing"
      ? copy.prompt.check
      : step === "size" || step === "confirming"
        ? copy.size.confirm
        : step === "ready"
          ? copy.ready.draw
          : copy.result.another;
  const submittingLabel =
    step === "sizing"
      ? copy.prompt.checking
      : step === "confirming"
        ? copy.size.confirming
        : copy.ready.drawing;
  const blocked = error !== null && reloadable(error.key);
  const submitDisabled =
    blocked ||
    (step === "prompt" && !promptOk(s.prompt)) ||
    (step === "size" && (wErr !== null || hErr !== null));
  const cancelLabel =
    step === "confirming"
      ? copy.dialog.close
      : busy
        ? copy.dialog.stopWaiting
        : step === "result"
          ? copy.dialog.done
          : copy.dialog.close;
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitDisabled) return;
    if (step === "prompt") actions.submitPrompt();
    else if (step === "size") actions.confirm();
    else if (step === "ready" || step === "result") actions.draw();
  };

  const room = s.room;
  const shrinks = room !== null && (Number(s.size.w) < room.w || Number(s.size.h) < room.h);

  return (
    <EntityFormDialog
      open={s.open}
      title={copy.dialog.title}
      subtitle={copy.dialog.subtitle}
      scrollable
      submitLabel={submitLabel}
      submittingLabel={submittingLabel}
      submitting={busy}
      submitDisabled={submitDisabled}
      submitDescribedBy={
        blocked ? "layout-ai-error" : wErr || hErr ? "layout-ai-size-error" : undefined
      }
      cancelLabel={cancelLabel}
      dismissible={step !== "confirming"}
      onClose={() => (busy ? actions.stop() : actions.close())}
      onSubmit={onSubmit}
    >
      {(step === "prompt" || step === "sizing") && (
        <div className="flex flex-col gap-1">
          <DialogTextarea
            ref={promptRef}
            label={copy.prompt.label}
            placeholder={copy.prompt.placeholder}
            rows={5}
            value={s.prompt}
            readOnly={step === "sizing"}
            onChange={(e) => actions.editPrompt(e.target.value)}
          />
          <p className={`text-right ${NOTE}`}>
            {copy.prompt.counter(count)}
            {atLimit ? ` ${copy.prompt.limit}` : ""}
          </p>
          {s.image && (
            <div className="flex flex-col gap-2">
              {imagePreviewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imagePreviewUrl}
                  alt={copy.image.alt}
                  className="max-h-40 w-full rounded-md border border-border object-contain"
                />
              )}
              <DialogCheckbox
                label={copy.image.use}
                checked={s.useImage}
                disabled={step === "sizing"}
                onChange={actions.toggleImage}
              />
              {s.useImage && provider && (
                <p className={NOTE}>{copy.image.privacy(providerName(provider))}</p>
              )}
            </div>
          )}
          {!s.image && onUploadPlan && (
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span className="text-label text-text-primary">{copy.image.add}</span>
                <input
                  type="file"
                  accept={PLAN_IMAGE_TYPES.join(",")}
                  className="text-label text-text-primary"
                  disabled={uploadBusy || step === "sizing"}
                  aria-describedby={uploadError ? "layout-ai-upload-error" : undefined}
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    if (file) onUploadPlan(file);
                  }}
                />
              </label>
              {uploadBusy && (
                <p role="status" className={NOTE}>
                  {copy.image.adding}
                </p>
              )}
              {uploadError && (
                <p id="layout-ai-upload-error" role="alert" className="text-label text-danger">
                  {uploadError}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {(step === "size" || step === "confirming") && s.suggestion && room && (
        <div className="flex flex-col gap-3">
          <p className="text-body font-semibold text-text-primary">
            {copy.size.preview(Number(s.size.w) || 0, Number(s.size.h) || 0)}
          </p>
          <p className="text-label text-text-primary">{s.suggestion.reason}</p>
          <div>
            <p className="text-label font-semibold text-text-primary">{copy.size.why}</p>
            <p className={NOTE}>{s.suggestion.sizeReason}</p>
          </div>
          {s.suggestion.adjusted && <p className={NOTE}>{copy.size.adjusted}</p>}
          <p className={NOTE}>{copy.size.now(room.w, room.h)}</p>
          <div className="grid grid-cols-2 gap-3">
            <DialogField
              ref={widthRef}
              icon="grid_view"
              label={copy.size.width}
              inputMode="numeric"
              value={s.size.w}
              disabled={step === "confirming"}
              aria-invalid={wErr !== null}
              onChange={(e) => actions.editSize("w", e.target.value)}
            />
            <DialogField
              icon="grid_view"
              label={copy.size.height}
              inputMode="numeric"
              value={s.size.h}
              disabled={step === "confirming"}
              aria-invalid={hErr !== null}
              onChange={(e) => actions.editSize("h", e.target.value)}
            />
          </div>
          <p className={NOTE}>{copy.size.range(min.w, min.h, LAYOUT_LIMITS.grid)}</p>
          {(wErr || hErr) && (
            <p id="layout-ai-size-error" className="text-label text-danger">
              {wErr ?? hErr}
            </p>
          )}
          {shrinks && !wErr && !hErr && <p className={NOTE}>{copy.size.shrinkNote}</p>}
          <p className={NOTE}>{copy.size.saveNote}</p>
          <div>
            <Button
              variant="text"
              size="sm"
              disabled={step === "confirming"}
              onClick={actions.changePrompt}
            >
              {copy.size.changePrompt}
            </Button>
          </div>
        </div>
      )}

      {(step === "ready" || step === "drawing") && room && (
        <div className="flex flex-col gap-2">
          <p ref={savedRef} tabIndex={-1} className="text-label text-text-primary">
            {copy.ready.saved(room.w, room.h)}
          </p>
          {step === "drawing" && (
            <>
              <p className={NOTE}>{copy.ready.patience}</p>
              <p className={NOTE}>{copy.ready.stopHint}</p>
              {waitPhase >= 1 && <p className={NOTE}>{copy.ready.background}</p>}
            </>
          )}
        </div>
      )}

      {step === "result" && (
        <LayoutAiResult s={s} headingRef={headingRef} onSelect={actions.select} />
      )}

      <p role="status" aria-live="polite" className={NOTE}>
        {statusText(s, waitPhase)}
      </p>

      {error && (
        <div
          id="layout-ai-error"
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className="flex flex-col gap-2 px-1 text-label text-danger"
        >
          <p>{copy.errors[error.key]}</p>
          {error.key === "prompt_invalid" && error.reason && (
            <p>
              {copy.invalidLead} {error.reason}
            </p>
          )}
          {error.key === "out_of_bounds" && error.min && (
            <div className="flex flex-wrap items-center gap-2">
              <span>{copy.size.minimum(error.min.w, error.min.h)}</span>
              <Button variant="tonal" size="sm" onClick={actions.useMin}>
                {copy.useMin(error.min.w, error.min.h)}
              </Button>
            </div>
          )}
          {reloadable(error.key) && (
            <div>
              <Button variant="tonal" size="sm" onClick={onReload}>
                {copy.reload}
              </Button>
            </div>
          )}
          {SETTINGS_ERRORS.includes(error.key) && (
            <div>
              <Button variant="tonal" size="sm" onClick={onSettings}>
                {copy.button.settingsLink}
              </Button>
            </div>
          )}
        </div>
      )}
    </EntityFormDialog>
  );
}
