import { useId } from "react";
import { MUSIC_LIMITS, type MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { DialogField, EntityFormDialog } from "../EntityFormDialog";
import { renameGate, type RenameForm } from "./music-state";

const copy = musicCopy.rename;

export type RenameDialogProps = {
  /** Null when the dialog is closed. */
  state: { track: MusicLibraryTrackDto; form: RenameForm } | null;
  /** A refusal from the last attempt (the typed values are kept). */
  error: string | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onTitle: (title: string) => void;
  onArtist: (artist: string) => void;
};

const hintOf = { unchanged: copy.unchanged, title: copy.emptyTitle, artist: copy.artistTooLong };

/** Rename dialog for one track. Pure view; state lives in `useMusicRows`. Enter saves, Esc cancels. */
export function RenameDialog(p: RenameDialogProps) {
  const id = useId();
  if (!p.state) return null;
  const { track, form } = p.state;
  const gate = renameGate(track, form);
  const hintId = `${id}-hint`;
  const showHint = !gate.open && !p.saving;
  return (
    <EntityFormDialog
      open
      title={copy.title}
      submitLabel={copy.submit}
      submitting={p.saving}
      submittingLabel={copy.submitting}
      submitDisabled={!gate.open}
      submitDescribedBy={showHint ? hintId : undefined}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onSubmit();
      }}
    >
      <DialogField
        label={copy.titleLabel}
        icon="edit"
        value={form.title}
        maxLength={MUSIC_LIMITS.title}
        autoComplete="off"
        disabled={p.saving}
        onChange={(e) => p.onTitle(e.target.value)}
      />
      <DialogField
        label={copy.artistLabel}
        icon="edit"
        value={form.artist}
        maxLength={MUSIC_LIMITS.artist}
        autoComplete="off"
        disabled={p.saving}
        onChange={(e) => p.onArtist(e.target.value)}
      />
      {showHint && (
        <p id={hintId} className="text-caption text-text-secondary">
          {hintOf[gate.reason]}
        </p>
      )}
    </EntityFormDialog>
  );
}
