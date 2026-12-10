import { useId } from "react";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { Button } from "../Button";
import { DialogCheckbox, DialogField } from "../EntityFormDialog";
import {
  loungeBlockedText,
  loungeQuotaText,
  loungeUploadGate,
  type MemberQuota,
} from "./lounge-upload";
import type { UploadForm } from "./music-state";

const copy = musicCopy.lounge;
const upload = musicCopy.upload;

export type LoungeUploadFormProps = {
  form: UploadForm;
  /** A refusal from the last attempt (the form and file are kept). */
  error: string | null;
  uploading: boolean;
  cancelled: boolean;
  /** The member's own used space; null when not known (no quota line, no pre-check). */
  quota: MemberQuota | null;
  /** The queue is full: the upload is blocked. */
  full: boolean;
  onPick: (file: File | undefined) => void;
  onTitle: (title: string) => void;
  onArtist: (artist: string) => void;
  onLicence: (on: boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
};

/** The "Upload MP3" form of the lounge panel (PRE-15). Pure view; state lives in `useLoungeUpload`. */
export function LoungeUploadForm(p: LoungeUploadFormProps) {
  const id = useId();
  const { form } = p;
  const gate = loungeUploadGate(form, { busy: p.uploading, quota: p.quota, full: p.full });
  const hintId = `${id}-hint`;
  const statusId = `${id}-status`;
  const showHint = !gate.open && !p.uploading;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (gate.open) p.onSubmit();
      }}
    >
      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1">
          <span className="text-label text-text-primary">{copy.uploadFileLabel}</span>
          <input
            type="file"
            accept=".mp3,audio/mpeg"
            className="min-w-0 text-label text-text-primary"
            disabled={p.uploading}
            aria-describedby={statusId}
            onChange={(e) => p.onPick(e.target.files?.[0])}
          />
        </label>
        <p id={statusId} className="break-all text-caption text-text-secondary">
          {form.file ? form.fileName : upload.noFile}
        </p>
      </div>

      <DialogField
        label={upload.titleLabel}
        icon="edit"
        value={form.title}
        maxLength={MUSIC_LIMITS.title}
        autoComplete="off"
        disabled={p.uploading}
        onChange={(e) => p.onTitle(e.target.value)}
      />
      <DialogField
        label={upload.artistLabel}
        icon="edit"
        value={form.artist}
        maxLength={MUSIC_LIMITS.artist}
        autoComplete="off"
        disabled={p.uploading}
        onChange={(e) => p.onArtist(e.target.value)}
      />

      <div className="flex flex-col">
        <DialogCheckbox
          label={upload.licence}
          checked={form.licence}
          disabled={p.uploading}
          onChange={(e) => p.onLicence(e.target.checked)}
        />
        <p className="text-caption text-text-secondary">{upload.licenceHelp}</p>
      </div>

      {p.quota && <p className="text-caption text-text-secondary">{loungeQuotaText(p.quota)}</p>}

      {p.error && (
        <div role="alert" className="break-words text-label text-danger">
          {p.error}
        </div>
      )}

      {p.uploading && (
        <div className="flex flex-col gap-2">
          <div
            role="progressbar"
            aria-label={upload.uploading(form.fileName)}
            className="h-2 w-full overflow-hidden rounded-full bg-divider"
          >
            <div className="h-full w-1/3 animate-pulse rounded-full bg-workspace-action" />
          </div>
          <p role="status" className="break-all text-caption text-text-secondary">
            {upload.uploading(form.fileName)}
          </p>
          <p className="text-caption text-text-secondary">{copy.uploadCloseNote}</p>
          <Button variant="tonal" onClick={p.onCancel}>
            {upload.cancelUpload}
          </Button>
        </div>
      )}
      {p.cancelled && !p.uploading && (
        <p role="status" className="text-caption text-text-secondary">
          {upload.cancelled}
        </p>
      )}
      {showHint && (
        <p id={hintId} className="text-caption text-text-secondary">
          {loungeBlockedText(gate.reason)}
        </p>
      )}
      {!p.uploading && (
        <Button
          type="submit"
          aria-disabled={!gate.open || undefined}
          aria-describedby={showHint ? hintId : undefined}
        >
          {upload.submit}
        </Button>
      )}
    </form>
  );
}
