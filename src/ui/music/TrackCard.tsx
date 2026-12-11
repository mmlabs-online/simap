import {
  durationLabel,
  formatDuration,
  formatTrackSize,
  formatUploadedAt,
} from "@/lib/music/format";
import type { MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { Button } from "../Button";
import { Card } from "../Card";
import { isMemberUpload, uploaderLabel } from "./music-state";

const copy = musicCopy.list;
const rows = musicCopy.rows;

/** One library track with its row actions: Rename, and Hide (Shown tab) or Show (Hidden tab). */
export function TrackCard({
  track,
  pending,
  onRename,
  onToggleHidden,
  onDelete,
}: {
  track: MusicLibraryTrackDto;
  /** A row action is running (on any row): all row actions are disabled. */
  pending: boolean;
  onRename: (track: MusicLibraryTrackDto) => void;
  onToggleHidden: (track: MusicLibraryTrackDto) => void;
  onDelete: (track: MusicLibraryTrackDto) => void;
}) {
  return (
    <li>
      <Card className="flex flex-col gap-2 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="min-w-0 text-label font-semibold break-words text-text-primary">
              {track.title}
            </h3>
            <p className="text-caption break-words text-text-secondary">
              {track.artist ?? copy.noArtist}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isMemberUpload(track) && (
              <span className="rounded-lg border border-border px-2 text-caption text-text-secondary">
                {copy.memberUploadBadge}
              </span>
            )}
            {track.hidden && (
              <span className="rounded-lg border border-border px-2 text-caption text-text-secondary">
                {copy.hiddenBadge}
              </span>
            )}
            <span className="rounded-lg border border-border px-2 text-caption text-text-secondary">
              {copy.formatBadge[track.format]}
            </span>
          </div>
        </div>
        <p className="flex flex-wrap gap-x-4 text-caption text-text-secondary">
          <span>
            <span className="sr-only">{copy.length}: </span>
            <span aria-hidden="true">{formatDuration(track.durationMs)}</span>
            <span className="sr-only">{durationLabel(track.durationMs)}</span>
          </span>
          <span>
            <span className="sr-only">{copy.size}: </span>
            {formatTrackSize(track.sizeBytes)}
          </span>
        </p>
        <p className="text-caption break-words text-text-secondary">
          {copy.uploadedBy(uploaderLabel(track.uploadedByName), formatUploadedAt(track.uploadedAt))}
          {track.uploadedByDeactivated && (
            <span className="ml-2 rounded-lg border border-border px-2">
              {copy.deactivatedMark}
            </span>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="tonal"
            icon="edit"
            disabled={pending}
            aria-label={rows.renameLabel(track.title)}
            data-track-action={track.id}
            onClick={() => onRename(track)}
          >
            {rows.rename}
          </Button>
          <Button
            variant="tonal"
            icon={track.hidden ? "visibility" : "visibility_off"}
            disabled={pending}
            aria-label={track.hidden ? rows.showLabel(track.title) : rows.hideLabel(track.title)}
            onClick={() => onToggleHidden(track)}
          >
            {track.hidden ? rows.show : rows.hide}
          </Button>
          <Button
            variant="tonal"
            disabled={pending}
            aria-label={rows.deleteLabel(track.title)}
            onClick={() => onDelete(track)}
          >
            {rows.delete}
          </Button>
        </div>
      </Card>
    </li>
  );
}
