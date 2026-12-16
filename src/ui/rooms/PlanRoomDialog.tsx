"use client";

import { useEffect, useRef } from "react";
import type { AiProvider } from "@/lib/ai-settings";
import { AI_PROMPT_MAX } from "@/lib/layout-ai/api";
import { AI_MIN_GRID } from "@/lib/layout-ai/size-fit";
import { promptLength } from "@/lib/layout-editor/ai-dialog";
import {
  canAnalyse,
  canCreate,
  planFormErrors,
  type PlanDialogState,
  type PlanErrorKey,
} from "@/lib/rooms/plan-dialog";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import { PLAN_IMAGE_TYPES } from "@/lib/validate/plan-image";
import { Button } from "../Button";
import { layoutAiCopy, providerName } from "../copy/layout-ai";
import { planRoomCopy, planRoomErrorMessage } from "../copy/plan-room";
import { roomsCopy } from "../copy/rooms";
import { DialogField, DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import { codeInput } from "./room-form";
import type { PlanRoomApi } from "./plan-room-api";
import { usePlanRoomDialog, type PlanRoomActions } from "./usePlanRoomDialog";

const copy = planRoomCopy;
const NOTE = "text-label font-normal text-text-secondary";
const SETTINGS_ERRORS: readonly PlanErrorKey[] = [
  "key_invalid",
  "not_configured",
  "invalid_model",
  "image_unsupported",
];

type Props = {
  s: PlanDialogState;
  actions: PlanRoomActions;
  /** The org AI provider, for the privacy line. */
  provider: AiProvider | null;
  /** Blob URL of the prepared image. */
  previewUrl: string | null;
  onClose: () => void;
  onSettings: () => void;
};

/** The "New room from floor plan" dialog (LAY-08 phase 3): pick and describe, review the suggestion, create. Model text is shown as text only. */
export function PlanRoomDialogView({
  s,
  actions,
  provider,
  previewUrl,
  onClose,
  onSettings,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const { step, error } = s;
  const analysing = step === "analysing";
  const reviewing = step === "review" || step === "creating";

  useEffect(() => {
    if (error) alertRef.current?.focus();
    else if (step === "review") codeRef.current?.focus();
    else if (step === "input") fileRef.current?.focus();
  }, [step, error]);

  const errors = planFormErrors(s.form, s.taken);
  const count = promptLength(s.prompt);
  const preparing = s.image?.status === "preparing";
  const submitDisabled = reviewing ? !canCreate(s) : !canAnalyse(s);
  const codeError =
    errors.code === "taken"
      ? copy.review.codeTaken
      : errors.code === "empty"
        ? copy.review.codeEmpty
        : errors.code === "invalid"
          ? roomsCopy.fieldErrors.code
          : null;
  const nameError =
    errors.name === "empty"
      ? copy.review.nameEmpty
      : errors.name === "invalid"
        ? roomsCopy.fieldErrors.name
        : null;
  const sizeError =
    errors.w || errors.h
      ? layoutAiCopy.size.fieldErrors[(errors.w ?? errors.h) as "not_integer"]
      : null;
  const describedBy =
    reviewing && codeError
      ? "plan-room-code-error"
      : reviewing && sizeError
        ? "plan-room-size-error"
        : undefined;

  const close = () => {
    if (analysing) actions.stop();
    else if (actions.close()) onClose();
  };
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitDisabled) return;
    if (reviewing) actions.create();
    else actions.analyse();
  };

  return (
    <EntityFormDialog
      open
      title={copy.dialog.title}
      subtitle={copy.dialog.subtitle}
      scrollable
      submitLabel={reviewing ? copy.create.submit : copy.analyse.submit}
      submittingLabel={reviewing ? copy.create.submitting : copy.analyse.submitting}
      submitting={analysing || step === "creating" || step === "done"}
      submitDisabled={submitDisabled}
      submitDescribedBy={describedBy}
      cancelLabel={analysing ? copy.dialog.stopWaiting : copy.dialog.cancel}
      dismissible={step !== "creating" && step !== "done"}
      onClose={close}
      onSubmit={onSubmit}
    >
      {!reviewing && step !== "done" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              <span className="text-label text-text-primary">
                {s.image?.status === "ready" ? copy.image.replace : copy.image.label}
              </span>
              <input
                ref={fileRef}
                type="file"
                accept={PLAN_IMAGE_TYPES.join(",")}
                className="text-label text-text-primary"
                disabled={analysing || preparing}
                aria-describedby="plan-room-helper"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (file) actions.pick(file);
                }}
              />
            </label>
            <p id="plan-room-helper" className={NOTE}>
              {copy.image.helper}
            </p>
            {preparing && (
              <p role="status" className={NOTE}>
                {copy.image.preparing}
              </p>
            )}
            {previewUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt={copy.image.alt}
                className="max-h-40 w-full rounded-md border border-border object-contain"
              />
            )}
          </div>
          <div className="flex flex-col gap-1">
            <DialogTextarea
              label={layoutAiCopy.prompt.label}
              rows={4}
              value={s.prompt}
              readOnly={analysing}
              onChange={(e) => actions.editPrompt(e.target.value)}
            />
            <p className={`text-right ${NOTE}`}>
              {layoutAiCopy.prompt.counter(count)}
              {count >= AI_PROMPT_MAX ? ` ${layoutAiCopy.prompt.limit}` : ""}
            </p>
          </div>
          {provider && <p className={NOTE}>{layoutAiCopy.image.privacy(providerName(provider))}</p>}
          {analysing && (
            <>
              <p role="status" aria-live="polite" className={NOTE}>
                {copy.analyse.waiting}
              </p>
              <p className={NOTE}>{copy.analyse.stopHint}</p>
            </>
          )}
        </div>
      )}

      {reviewing && s.suggestion && (
        <div className="flex flex-col gap-3">
          <p className="text-label text-text-primary">{copy.review.intro}</p>
          <p className="text-label text-text-primary">{s.suggestion.reason}</p>
          <div>
            <p className="text-label font-semibold text-text-primary">{copy.review.why}</p>
            <p className={NOTE}>{s.suggestion.sizeReason}</p>
          </div>
          {s.suggestion.adjusted && <p className={NOTE}>{layoutAiCopy.size.adjusted}</p>}
          <div className="flex flex-col gap-1">
            <DialogField
              ref={codeRef}
              label={roomsCopy.fields.code}
              icon="grid_view"
              value={s.form.code}
              onChange={(e) => actions.editForm("code", codeInput(e.target.value))}
              autoCapitalize="characters"
              spellCheck={false}
              autoComplete="off"
              disabled={step === "creating"}
              aria-invalid={errors.code !== null}
              aria-describedby={codeError ? "plan-room-code-error" : undefined}
            />
            {codeError && (
              <p id="plan-room-code-error" className="text-label text-danger">
                {codeError}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <DialogField
              label={roomsCopy.fields.name}
              icon="meeting_room"
              value={s.form.name}
              onChange={(e) => actions.editForm("name", e.target.value)}
              autoComplete="off"
              disabled={step === "creating"}
              aria-invalid={errors.name !== null}
              aria-describedby={nameError ? "plan-room-name-error" : undefined}
            />
            {nameError && (
              <p id="plan-room-name-error" className="text-label text-danger">
                {nameError}
              </p>
            )}
          </div>
          <DialogField
            label={roomsCopy.fields.floor}
            icon="lan"
            value={s.form.floor}
            onChange={(e) => actions.editForm("floor", e.target.value)}
            autoComplete="off"
            disabled={step === "creating"}
            aria-invalid={errors.floor}
          />
          <DialogField
            label={roomsCopy.fields.description}
            icon="edit_square"
            value={s.form.description}
            onChange={(e) => actions.editForm("description", e.target.value)}
            autoComplete="off"
            disabled={step === "creating"}
            aria-invalid={errors.description}
          />
          <p className={NOTE}>{copy.review.optionalNote}</p>
          <div className="grid grid-cols-2 gap-3">
            <DialogField
              icon="grid_view"
              label={layoutAiCopy.size.width}
              inputMode="numeric"
              value={s.form.w}
              disabled={step === "creating"}
              aria-invalid={errors.w !== null}
              onChange={(e) => actions.editForm("w", e.target.value)}
            />
            <DialogField
              icon="grid_view"
              label={layoutAiCopy.size.height}
              inputMode="numeric"
              value={s.form.h}
              disabled={step === "creating"}
              aria-invalid={errors.h !== null}
              onChange={(e) => actions.editForm("h", e.target.value)}
            />
          </div>
          <p className={NOTE}>
            {layoutAiCopy.size.range(AI_MIN_GRID.w, AI_MIN_GRID.h, LAYOUT_LIMITS.grid)}
          </p>
          {sizeError && (
            <p id="plan-room-size-error" className="text-label text-danger">
              {sizeError}
            </p>
          )}
          <p className={NOTE}>{copy.review.sizeNote}</p>
          {step === "creating" && (
            <p role="status" aria-live="polite" className={NOTE}>
              {copy.review.creating}
            </p>
          )}
          <div>
            <Button variant="text" size="sm" disabled={step === "creating"} onClick={actions.back}>
              {copy.dialog.back}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <div
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className="flex flex-col gap-2 px-1 text-label text-danger"
        >
          <p>{planRoomErrorMessage(error)}</p>
          {error.key === "prompt_invalid" && error.reason && (
            <p>
              {layoutAiCopy.invalidLead} {error.reason}
            </p>
          )}
          {SETTINGS_ERRORS.includes(error.key) && (
            <div>
              <Button variant="tonal" size="sm" onClick={onSettings}>
                {copy.settings}
              </Button>
            </div>
          )}
        </div>
      )}
    </EntityFormDialog>
  );
}

/** Mounted while the dialog is open (a fresh state each time). `onCreated` gets the new room's code and the run to continue with. */
export function PlanRoomDialog({
  api,
  provider,
  onClose,
  onCreated,
  onSettings,
}: {
  api: PlanRoomApi;
  provider: AiProvider | null;
  onClose: () => void;
  onCreated: (code: string, runId: string) => void;
  onSettings: () => void;
}) {
  const { s, previewUrl, actions } = usePlanRoomDialog(api);
  const createdRef = useRef(onCreated);
  createdRef.current = onCreated;
  const created = s.created;
  useEffect(() => {
    if (created) createdRef.current(created.code, created.runId);
  }, [created]);
  return (
    <PlanRoomDialogView
      s={s}
      actions={actions}
      provider={provider}
      previewUrl={previewUrl}
      onClose={onClose}
      onSettings={onSettings}
    />
  );
}
