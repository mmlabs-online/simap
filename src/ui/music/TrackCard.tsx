import {
  durationLabel,
  formatDuration,
  formatTrackSize,
  formatUploadedAt,
} from "@/lib/music/format";
import type { MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { Card } from "../Card";
import { uploaderLabel } from "./music-state";

const copy = musicCopy.list;

/** One library track. Read-only for now; row actions come with SIM-163. */
export function TrackCard({ track }: { track: MusicLibraryTrackDto }) {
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
          <div className="flex items-center gap-2">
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
        </p>
      </Card>
    </li>
  );
}
