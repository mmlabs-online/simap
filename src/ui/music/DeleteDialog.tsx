import type { MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { EntityFormDialog } from "../EntityFormDialog";

const copy = musicCopy.delete;

export type DeleteDialogProps = {
  /** The track to delete; null when the dialog is closed. */
  track: MusicLibraryTrackDto | null;
  /** A refusal from the last attempt. */
  error: string | null;
  deleting: boolean;
  onClose: () => void;
  onSubmit: () => void;
};

/** Confirm dialog for deleting one track (permanent). Pure view; state lives in `useMusicRows`. */
export function DeleteDialog(p: DeleteDialogProps) {
  if (!p.track) return null;
  return (
    <EntityFormDialog
      open
      title={copy.title}
      submitLabel={copy.submit}
      submitting={p.deleting}
      submittingLabel={copy.submitting}
      dismissible={!p.deleting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onSubmit();
      }}
    >
      <div className="flex flex-col gap-1 text-label text-text-primary">
        <p>{copy.body(p.track.title)}</p>
        <p className="text-text-secondary">{copy.permanent}</p>
      </div>
    </EntityFormDialog>
  );
}
