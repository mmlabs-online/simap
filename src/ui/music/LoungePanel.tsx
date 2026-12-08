"use client";

import type { RefObject } from "react";
import { useId } from "react";
import { formatDuration } from "@/lib/music/format";
import { loungeView } from "@/lib/music/lounge-view";
import type { MusicLibraryTrackDto, MusicStateDto } from "@/lib/music/types";
import { Button } from "../Button";
import { CLIP } from "../clip";
import { musicCopy } from "../copy/music";
import { Icon } from "../Icon";
import type { LoungeApi } from "./lounge-api";
import type { MusicApi } from "./music-api";
import type { Refresh } from "./music-panel-actions";
import { TrackPicker } from "./TrackPicker";
import { useLoungePanel } from "./useLoungePanel";
import type { TrackLibraryStatus } from "./useTrackLibrary";

const copy = musicCopy.lounge;
const pickerCopy = musicCopy.picker;

export type LoungePanelViewProps = {
  state: MusicStateDto;
  /** Checked in to this room: shows Add track. A display gate only, the server enforces it. */
  checkedInHere: boolean;
  /** Shows Remove. A display gate only: the server enforces Admin. */
  isAdmin: boolean;
  busy: boolean;
  error: string | null;
  announce: string;
  onRemove: (itemId: string) => void;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  add: {
    open: boolean;
    onToggle: () => void;
    status: TrackLibraryStatus;
    tracks: readonly MusicLibraryTrackDto[];
    query: string;
    onQuery: (q: string) => void;
    onAdd: (trackId: string) => void;
    onRetry: () => void;
  };
};

const Artist = ({ artist }: { artist: string | null }) => (
  <span className={`text-caption text-text-secondary ${CLIP}`}>
    {artist ?? musicCopy.list.noArtist}
  </span>
);

/** The body of the lounge dialog: now playing and the queue for everyone, Add track for members checked in here. */
export function LoungePanelView(p: LoungePanelViewProps) {
  const listId = useId();
  const addId = useId();
  const v = loungeView(p.state, { checkedInHere: p.checkedInHere, isAdmin: p.isAdmin });
  const guard = (fn: () => void) => () => {
    if (!p.busy) fn();
  };

  return (
    <>
      <section aria-label={copy.nowPlaying} className="flex flex-col gap-1">
        <h3 className="text-caption text-text-secondary">{copy.nowPlaying}</h3>
        {v.playing ? (
          <>
            <p className={`text-body font-semibold ${CLIP}`}>{v.playing.track.title}</p>
            <Artist artist={v.playing.track.artist} />
            <p className={`text-caption text-text-secondary ${CLIP}`}>
              {copy.addedBy(v.playing.addedBy.name)}
            </p>
          </>
        ) : (
          <p className="text-label text-text-secondary">{copy.nothingPlaying}</p>
        )}
      </section>

      <section aria-labelledby={listId} className="flex flex-col gap-2">
        <h3
          id={listId}
          ref={p.headingRef}
          tabIndex={-1}
          className="text-label font-semibold outline-none"
        >
          {copy.queueHeading}
        </h3>
        {v.items.length === 0 ? (
          <p className="text-label text-text-secondary">{copy.queueEmpty}</p>
        ) : (
          <ol className="flex flex-col gap-1">
            {v.items.map((item, i) => {
              const head = v.playing !== null && i === 0;
              const label = head ? copy.removePlayingLabel : copy.removeLabel;
              return (
                <li
                  key={item.id}
                  aria-current={head ? "true" : undefined}
                  className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1 ${
                    head ? "border-border-strong bg-workspace-hover" : "border-border"
                  }`}
                >
                  <span className="flex min-w-0 flex-1 basis-40 flex-col">
                    {head && (
                      <span className="text-caption font-semibold">{copy.nowPlayingBadge}</span>
                    )}
                    <span className={`text-label ${CLIP}`}>{item.track.title}</span>
                    <Artist artist={item.track.artist} />
                    <span className={`text-caption text-text-secondary ${CLIP}`}>
                      {copy.addedBy(item.addedBy.name)}
                      {" · "}
                      {formatDuration(item.track.durationMs)}
                      {" · "}
                      {copy.position(i + 1, v.items.length)}
                    </span>
                  </span>
                  {v.canRemove && (
                    <Button
                      variant="text"
                      data-item-id={item.id}
                      aria-label={label(item.track.title, item.addedBy.name)}
                      aria-disabled={p.busy || undefined}
                      onClick={guard(() => p.onRemove(item.id))}
                    >
                      {copy.remove}
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {v.canAdd ? (
        <section className="flex flex-col gap-2">
          <Button
            variant="tonal"
            icon="add"
            aria-expanded={p.add.open}
            aria-controls={addId}
            onClick={p.add.onToggle}
          >
            {p.add.open ? copy.addClose : copy.addOpen}
          </Button>
          <div id={addId} hidden={!p.add.open}>
            {p.add.open && (
              <AddSection add={p.add} busy={p.busy} excludeIds={v.queuedTrackIds} full={v.full} />
            )}
          </div>
        </section>
      ) : (
        <p className="text-label text-text-secondary">{copy.checkInToListen}</p>
      )}

      {p.error && (
        <div role="alert" className="text-label text-danger">
          {p.error}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {p.announce}
      </p>
    </>
  );
}

function AddSection(p: {
  add: LoungePanelViewProps["add"];
  busy: boolean;
  excludeIds: string[];
  full: boolean;
}) {
  const { add } = p;
  if (add.status === "idle" || add.status === "loading") {
    return <p className="text-label text-text-secondary">{pickerCopy.loading}</p>;
  }
  if (add.status === "error") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-label text-danger">{pickerCopy.failed}</p>
        <Button variant="tonal" onClick={add.onRetry}>
          {pickerCopy.retry}
        </Button>
      </div>
    );
  }
  return (
    <TrackPicker
      tracks={add.tracks}
      excludeIds={p.excludeIds}
      query={add.query}
      onQuery={add.onQuery}
      onPick={add.onAdd}
      busy={p.busy}
      disabledNote={p.full ? copy.full : undefined}
      actionLabel={copy.addLabel}
    />
  );
}

export type LoungePanelProps = {
  roomId: string;
  /** The shown room's state; renders nothing unless it is a lounge. */
  state: MusicStateDto | null;
  checkedInHere: boolean;
  isAdmin: boolean;
  loungeApi: LoungeApi;
  musicApi: MusicApi;
  refresh: Refresh;
  refreshPresence: () => void;
};

/** The lounge body with its state and actions. It is the `lounge` slot of `MusicPanel`, so it mounts only while open. */
export function LoungePanel(p: LoungePanelProps) {
  const m = useLoungePanel(p);
  const { state } = p;
  if (state === null || state.source !== "lounge") return null;
  return (
    <LoungePanelView
      state={state}
      checkedInHere={p.checkedInHere}
      isAdmin={p.isAdmin}
      busy={m.ui.busy}
      error={m.ui.error}
      announce={m.ui.announce}
      onRemove={(id) => void m.actions.remove(p.roomId, state, id)}
      headingRef={m.headingRef}
      add={{
        open: m.addOpen,
        onToggle: m.toggleAdd,
        status: m.library.status,
        tracks: m.library.tracks,
        query: m.query,
        onQuery: m.setQuery,
        onAdd: (id) => {
          const t = m.library.tracks.find((x) => x.id === id);
          if (t) void m.actions.add(p.roomId, t);
        },
        onRetry: m.library.reload,
      }}
    />
  );
}

/** The map's "Queue (n)" button; renders only for a lounge. */
export function LoungeQueueButton({
  state,
  onOpen,
}: {
  state: MusicStateDto | null;
  onOpen: () => void;
}) {
  if (!state || state.source !== "lounge") return null;
  const n = state.queue.length;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={copy.openLabel(n)}
      onClick={onOpen}
      data-map-lounge-queue
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-border bg-surface px-3 text-label font-semibold text-text-primary shadow-sm hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action"
    >
      <Icon name="library_music" />
      <span>{copy.open(n)}</span>
    </button>
  );
}
