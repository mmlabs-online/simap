import { useId } from "react";
import { searchTracks } from "@/lib/music/track-search";
import { Button } from "../Button";
import { CLIP } from "../clip";
import { musicCopy } from "../copy/music";

const copy = musicCopy.picker;

type PickerTrack = { id: string; title: string; artist: string | null; hidden?: boolean };

export type TrackPickerProps<T extends PickerTrack = PickerTrack> = {
  tracks: readonly T[];
  excludeIds: ReadonlySet<string> | readonly string[];
  query: string;
  onQuery: (q: string) => void;
  onPick: (trackId: string) => void;
  /** A call is in flight: the buttons stay focusable but do nothing. */
  busy: boolean;
  /** When set, picking is not possible and this says why. */
  disabledNote?: string;
  /** The button's accessible name for a track, e.g. "Add X to the playlist". */
  actionLabel: (title: string) => string;
  emptyText?: string;
  /** An extra caption line per track (e.g. the uploader); it also describes the button. */
  meta?: (t: T) => string | null;
};

/** Search box and result list over library tracks. Controlled and neutral: the caller decides what picking does. */
export function TrackPicker<T extends PickerTrack>(p: TrackPickerProps<T>) {
  const id = useId();
  const results = searchTracks(p.tracks, p.query, p.excludeIds);
  const blocked = p.busy || p.disabledNote !== undefined;
  const noteId = `${id}-note`;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-label text-text-primary">{copy.searchLabel}</span>
        <input
          type="search"
          value={p.query}
          placeholder={copy.searchPlaceholder}
          autoComplete="off"
          onChange={(e) => p.onQuery(e.target.value)}
          className="min-h-control rounded-lg border border-border-strong bg-surface px-3 text-label text-text-primary outline-none placeholder:text-text-secondary"
        />
      </label>
      {p.disabledNote && (
        <p id={noteId} className="text-caption text-text-secondary">
          {p.disabledNote}
        </p>
      )}
      {results.length === 0 ? (
        <p className="text-label text-text-secondary">
          {p.query.trim() === "" ? (p.emptyText ?? copy.emptyLibrary) : copy.noResults}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {results.map((t) => {
            const meta = p.meta?.(t) ?? null;
            const metaId = `${id}-meta-${t.id}`;
            const describedBy = [p.disabledNote ? noteId : null, meta ? metaId : null]
              .filter(Boolean)
              .join(" ");
            return (
              <li key={t.id}>
                <Button
                  variant="tonal"
                  fullWidth
                  className="justify-start whitespace-normal!"
                  aria-label={p.actionLabel(t.title)}
                  aria-disabled={blocked || undefined}
                  aria-describedby={describedBy || undefined}
                  onClick={() => {
                    if (!blocked) p.onPick(t.id);
                  }}
                >
                  <span className="flex min-w-0 flex-col items-start py-1 text-left">
                    <span className={`max-w-full ${CLIP}`}>{t.title}</span>
                    {t.artist && (
                      <span className={`max-w-full text-caption text-text-secondary ${CLIP}`}>
                        {t.artist}
                      </span>
                    )}
                    {meta && (
                      <span
                        id={metaId}
                        className="max-w-full break-words text-caption text-text-secondary"
                      >
                        {meta}
                      </span>
                    )}
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
