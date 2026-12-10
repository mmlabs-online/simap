import { useId, useState } from "react";
import { formatTrackSize, usedPercent } from "@/lib/music/format";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { Button } from "../Button";
import { DialogCheckbox, DialogField } from "../EntityFormDialog";
import { Icon } from "../Icon";
import {
  loungeBlockedText,
  loungeQuotaText,
  loungeUploadGate,
  type MemberQuota,
} from "./lounge-upload";
import { PricedText } from "./LoungePrice";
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
  /** The upload + queue price shown on the submit button; null while no price is shown (points off). */
  price: number | null;
  /** Why the balance blocks the upload (shown after the form's own reasons), else null. */
  costBlock: string | null;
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
  const [dragging, setDragging] = useState(false);
  const gate = loungeUploadGate(form, { busy: p.uploading, quota: p.quota, full: p.full });
  const hintId = `${id}-hint`;
  const statusId = `${id}-status`;
  const hint = !gate.open ? loungeBlockedText(gate.reason) : p.costBlock;
  const blocked = !gate.open || p.costBlock !== null;
  const showHint = hint !== null && !p.uploading;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) p.onSubmit();
      }}
    >
      <div className="flex flex-col gap-1">
        <label
          className="flex flex-col gap-1"
          onDragOver={(e) => {
            if (p.uploading) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!p.uploading) p.onPick(e.dataTransfer.files?.[0]);
          }}
        >
          <span className="text-label text-text-primary">{copy.uploadFileLabel}</span>
          <input
            type="file"
            accept=".mp3,audio/mpeg"
            className="peer sr-only"
            disabled={p.uploading}
            aria-describedby={statusId}
            onChange={(e) => p.onPick(e.target.files?.[0])}
          />
          <span
            className={`flex items-center gap-3 rounded-xl border-2 border-dashed px-3 py-3 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-workspace-action ${
              p.uploading
                ? "cursor-not-allowed opacity-50"
                : "cursor-pointer hover:border-border-strong"
            } ${
              dragging
                ? "border-workspace-action bg-ink-tint"
                : form.file
                  ? "border-border bg-ink-tint"
                  : "border-border"
            }`}
          >
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
                form.file ? "bg-workspace-action text-on-action" : "bg-ink-tint text-text-secondary"
              }`}
            >
              <Icon name={form.file ? "music_note" : "upload"} size={22} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              {form.file ? (
                <>
                  <span id={statusId} className="break-all text-label font-semibold">
                    {form.fileName}
                  </span>
                  <span className="text-caption text-text-secondary">
                    {formatTrackSize(form.fileSize)}
                    {" · "}
                    <span className="font-semibold text-workspace-action">{copy.dropChange}</span>
                  </span>
                </>
              ) : (
                <>
                  <span className="text-label font-semibold">{copy.dropChoose}</span>
                  <span id={statusId} className="text-caption text-text-secondary">
                    <span className="sr-only">{upload.noFile} </span>
                    {copy.dropHint}
                  </span>
                </>
              )}
            </span>
          </span>
        </label>
        <p className="text-caption text-text-secondary">{upload.licenceHelp}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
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
          icon="person"
          value={form.artist}
          maxLength={MUSIC_LIMITS.artist}
          autoComplete="off"
          disabled={p.uploading}
          onChange={(e) => p.onArtist(e.target.value)}
        />
      </div>

      <DialogCheckbox
        label={upload.licence}
        checked={form.licence}
        disabled={p.uploading}
        onChange={(e) => p.onLicence(e.target.checked)}
      />

      {p.quota && (
        <div className="flex flex-col gap-1">
          <p className="text-caption text-text-secondary">{loungeQuotaText(p.quota)}</p>
          <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-divider">
            <div
              className="h-full rounded-full bg-workspace-action"
              style={{ width: `${usedPercent(p.quota.usedBytes, p.quota.limitBytes)}%` }}
            />
          </div>
        </div>
      )}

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
          {hint}
        </p>
      )}
      {!p.uploading && (
        <Button
          type="submit"
          icon="upload"
          aria-disabled={blocked || undefined}
          aria-describedby={showHint ? hintId : undefined}
        >
          {p.price === null ? (
            upload.submit
          ) : (
            <PricedText lead={copy.uploadAndQueue} price={p.price} />
          )}
        </Button>
      )}
    </form>
  );
}
