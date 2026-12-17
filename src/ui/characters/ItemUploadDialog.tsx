import { useId } from "react";
import type { HairMode } from "@/lib/sprites/character";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { WARDROBE_LIMITS } from "@/lib/wardrobe/types";
import { charactersCopy } from "../copy/characters";
import { DialogCheckbox, DialogField, DialogSelect, EntityFormDialog } from "../EntityFormDialog";
import { WornGrid } from "./WornGrid";
import type { WornPreview } from "./useWornPreview";
import { formVerdict, uploadErrorMessage, uploadGate, type UploadForm } from "./wardrobe-upload";

const copy = charactersCopy.upload;
const HAIR_MODES: readonly HairMode[] = ["full", "trim", "hidden"];

export type ItemUploadDialogProps = {
  /** Null when the dialog is closed. */
  form: UploadForm | null;
  /** A failure from the last submit (the form and file are kept). */
  error: string | null;
  submitting: boolean;
  /** Another write holds the page lock. */
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onPick: (file: File | undefined) => void;
  onChange: (patch: Partial<UploadForm>) => void;
  /** The picked sheet on the sample character (from `useWornPreview`). */
  worn?: WornPreview;
};

/** Upload (create) and replace dialog for one wardrobe slot. Pure view; state lives in `useItemUpload`. */
export function ItemUploadDialog({
  form,
  error,
  submitting,
  busy,
  onClose,
  onSubmit,
  onPick,
  onChange,
  worn,
}: ItemUploadDialogProps) {
  const id = useId();
  if (!form) return null;
  const { slot, file } = form;
  const tpl = wardrobeTemplate(slot);
  const create = form.mode === "create";
  const verdict = formVerdict(form);
  const gate = uploadGate(form, verdict, busy || submitting);
  const refusal =
    verdict && !verdict.ok
      ? uploadErrorMessage(verdict.code, slot, { cells: verdict.cells, px: verdict.px })
      : null;
  const hintId = `${id}-hint`;
  const alertId = `${id}-alert`;
  const statusId = `${id}-status`;
  const slotName = copy.slotOne[slot];

  return (
    <EntityFormDialog
      open
      wide
      scrollable
      title={create ? copy.titleCreate(slotName) : copy.titleReplace(form.itemName ?? "")}
      submitLabel={create ? copy.submit : copy.submitReplace}
      submitting={submitting}
      submittingLabel={copy.submitting}
      dismissible={!submitting}
      submitDisabled={!gate.open}
      submitDescribedBy={gate.open || submitting ? undefined : hintId}
      error={error}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {!create && (
        <p className="text-caption text-text-secondary">
          {slot === "pet" ? copy.keepsNotePet : copy.keepsNote}
        </p>
      )}

      <div className="flex flex-col gap-1">
        <a
          href={`/wardrobe-templates/${slot}.png`}
          download
          className="w-fit text-label font-semibold text-text-primary underline"
        >
          {copy.template}
        </a>
        <p className="text-caption text-text-secondary">
          {slot === "pet"
            ? copy.templateHintPet(tpl.width, tpl.height)
            : copy.templateHint(tpl.width, tpl.height)}
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1">
          <span className="text-label text-text-primary">{copy.fileLabel}</span>
          <input
            type="file"
            accept="image/png"
            className="text-label text-text-primary"
            disabled={submitting}
            aria-invalid={refusal ? true : undefined}
            aria-describedby={refusal ? alertId : statusId}
            onChange={(e) => onPick(e.target.files?.[0])}
          />
        </label>
        <p
          id={statusId}
          aria-busy={file.kind === "checking" ? true : undefined}
          className="text-caption text-text-secondary"
        >
          {file.kind === "none" && copy.noFile}
          {file.kind === "checking" && copy.checking(file.name)}
          {file.kind === "refused" && file.name}
          {file.kind === "ready" && (
            <>
              {copy.ready(file.name)}
              {verdict?.ok && verdict.unchecked && ` ${copy.unchecked}`}
            </>
          )}
        </p>
        {refusal && (
          <p id={alertId} role="alert" className="text-label text-danger">
            {refusal}
          </p>
        )}
      </div>

      {file.kind === "ready" && (
        <figure className="flex flex-col gap-2">
          <div className="flex flex-wrap items-start gap-4 overflow-x-auto">
            {[1, 2].map((scale) => (
              <img
                key={scale}
                src={file.url}
                alt={copy.previewAlt(scale)}
                width={tpl.width * scale}
                height={tpl.height * scale}
                style={{ imageRendering: "pixelated" }}
                className="max-w-none border border-divider"
              />
            ))}
          </div>
          <figcaption className="text-caption text-text-secondary">
            {copy.previewCaption}
          </figcaption>
        </figure>
      )}

      {file.kind === "ready" && worn && (
        <section className="flex flex-col gap-2">
          <h3 className="text-label font-semibold text-text-primary">
            {slot === "pet" ? copy.pet.heading : copy.worn.heading}
          </h3>
          <WornGrid
            state={worn.state}
            atlas={worn.atlas}
            grid={worn.grid}
            pet={slot === "pet" ? worn.pet : undefined}
          />
          {worn.hairDefaulted && (
            <p className="text-caption text-text-secondary">{copy.worn.hairHint}</p>
          )}
        </section>
      )}

      {create && (
        <>
          <DialogField
            label={copy.nameLabel}
            icon="edit"
            value={form.name}
            maxLength={WARDROBE_LIMITS.name}
            autoComplete="off"
            disabled={submitting}
            onChange={(e) => onChange({ name: e.target.value })}
          />
          {(slot === "top" || slot === "outfit") && (
            <DialogCheckbox
              label={copy.recolourable}
              checked={form.recolourable}
              disabled={submitting}
              onChange={(e) => onChange({ recolourable: e.target.checked })}
            />
          )}
          {slot === "headwear" && (
            <DialogSelect
              label={copy.hairMode.label}
              icon="edit"
              value={form.hairMode ?? ""}
              disabled={submitting}
              onChange={(e) => onChange({ hairMode: (e.target.value || null) as HairMode | null })}
            >
              <option value="">{copy.hairMode.choose}</option>
              {HAIR_MODES.map((m) => (
                <option key={m} value={m}>
                  {copy.hairMode[m]}
                </option>
              ))}
            </DialogSelect>
          )}
        </>
      )}

      <div className="flex flex-col">
        <DialogCheckbox
          label={copy.licence}
          checked={form.licence}
          disabled={submitting}
          onChange={(e) => onChange({ licence: e.target.checked })}
        />
        <p className="text-caption text-text-secondary">{copy.licenceHelp}</p>
      </div>

      {!gate.open && !submitting && (
        <p id={hintId} className="text-caption text-text-secondary">
          {copy.blocked[gate.reason]}
        </p>
      )}
    </EntityFormDialog>
  );
}
