import { useId } from "react";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { DialogCheckbox, DialogField, EntityFormDialog } from "../EntityFormDialog";
import { uploadGate, type UploadForm } from "./music-state";

const copy = musicCopy.upload;

export type UploadDialogProps = {
  /** Null when the dialog is closed. */
  form: UploadForm | null;
  /** A refusal from the last attempt (the form and file are kept). */
  error: string | null;
  uploading: boolean;
  cancelled: boolean;
  usedBytes: number;
  limitBytes: number;
  /** Closes the dialog; while uploading it cancels the upload instead. */
  onClose: () => void;
  onSubmit: () => void;
  onPick: (file: File | undefined) => void;
  onTitle: (title: string) => void;
  onArtist: (artist: string) => void;
  onLicence: (on: boolean) => void;
};

/** Upload dialog for one track. Pure view; state lives in `useMusicUpload`. */
export function UploadDialog(p: UploadDialogProps) {
  const id = useId();
  if (!p.form) return null;
  const { form } = p;
  const gate = uploadGate(form, {
    busy: p.uploading,
    usedBytes: p.usedBytes,
    limitBytes: p.limitBytes,
  });
  const hintId = `${id}-hint`;
  const statusId = `${id}-status`;
  const showHint = !gate.open && !p.uploading;
  return (
    <EntityFormDialog
      open
      scrollable
      title={copy.title}
      submitLabel={copy.submit}
      submitting={p.uploading}
      submittingLabel={copy.submitting}
      cancelLabel={p.uploading ? copy.cancelUpload : undefined}
      submitDisabled={!gate.open}
      submitDescribedBy={showHint ? hintId : undefined}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onSubmit();
      }}
    >
      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1">
          <span className="text-label text-text-primary">{copy.fileLabel}</span>
          <input
            type="file"
            accept=".mp3,.mp4,.m4a,audio/mpeg,audio/mp4"
            className="text-label text-text-primary"
            disabled={p.uploading}
            aria-describedby={statusId}
            onChange={(e) => p.onPick(e.target.files?.[0])}
          />
        </label>
        <p id={statusId} className="text-caption text-text-secondary">
          {form.file ? form.fileName : copy.noFile}
        </p>
      </div>

      <DialogField
        label={copy.titleLabel}
        icon="edit"
        value={form.title}
        maxLength={MUSIC_LIMITS.title}
        autoComplete="off"
        disabled={p.uploading}
        onChange={(e) => p.onTitle(e.target.value)}
      />
      <DialogField
        label={copy.artistLabel}
        icon="edit"
        value={form.artist}
        maxLength={MUSIC_LIMITS.artist}
        autoComplete="off"
        disabled={p.uploading}
        onChange={(e) => p.onArtist(e.target.value)}
      />

      <div className="flex flex-col">
        <DialogCheckbox
          label={copy.licence}
          checked={form.licence}
          disabled={p.uploading}
          onChange={(e) => p.onLicence(e.target.checked)}
        />
        <p className="text-caption text-text-secondary">{copy.licenceHelp}</p>
      </div>

      {p.uploading && (
        <div className="flex flex-col gap-2">
          <div
            role="progressbar"
            aria-label={copy.uploading(form.fileName)}
            className="h-2 w-full overflow-hidden rounded-full bg-divider"
          >
            <div className="h-full w-1/3 animate-pulse rounded-full bg-workspace-action" />
          </div>
          <p role="status" className="text-caption text-text-secondary">
            {copy.uploading(form.fileName)}
          </p>
        </div>
      )}
      {p.cancelled && !p.uploading && (
        <p role="status" className="text-caption text-text-secondary">
          {copy.cancelled}
        </p>
      )}
      {showHint && (
        <p id={hintId} className="text-caption text-text-secondary">
          {copy.blocked[gate.reason]}
        </p>
      )}
    </EntityFormDialog>
  );
}
