"use client";

import type { RefObject } from "react";
import { useEffect, useId, useRef } from "react";
import { formatDuration } from "@/lib/music/format";
import { loungeView, ownTracks } from "@/lib/music/lounge-view";
import type { LoungeItemDto, MusicLibraryTrackDto, MusicStateDto } from "@/lib/music/types";
import { Button } from "../Button";
import { CLIP } from "../clip";
import { musicCopy } from "../copy/music";
import { Icon } from "../Icon";
import type { LoungeApi } from "./lounge-api";
import type { MusicApi } from "./music-api";
import type { Refresh } from "./music-panel-actions";
import { uploadedByText } from "./music-state";
import { LoungeUploadForm, type LoungeUploadFormProps } from "./LoungeUploadForm";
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
  /** "My uploads": the viewer's own tracks with Delete my upload (OQ-181), open with or without a check-in. */
  mine: {
    open: boolean;
    onToggle: () => void;
    status: TrackLibraryStatus;
    tracks: readonly MusicLibraryTrackDto[];
    /** The track whose inline confirm is open. */
    confirmId: string | null;
    onAskDelete: (trackId: string) => void;
    onCancelDelete: () => void;
    onDelete: (trackId: string) => void;
    onRetry: () => void;
  };
  /** "Upload MP3" for a member checked in here (PRE-15). Only one of Add track, My uploads and Upload is open. */
  upload: { open: boolean; onToggle: () => void } & Omit<LoungeUploadFormProps, "full">;
};

const uploaderLine = (item: LoungeItemDto): string | null =>
  item.uploadedBy && item.uploadedAt
    ? uploadedByText(item.uploadedBy.name, item.uploadedBy.deactivated, item.uploadedAt)
    : null;

const Uploader = ({ item }: { item: LoungeItemDto }) => {
  const line = uploaderLine(item);
  return line ? <p className="break-words text-caption text-text-secondary">{line}</p> : null;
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
  const mineId = useId();
  const uploadId = useId();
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
            <Uploader item={v.playing} />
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
                    <Uploader item={item} />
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
          <Button
            variant="tonal"
            icon="upload"
            aria-expanded={p.upload.open}
            aria-controls={uploadId}
            onClick={p.upload.onToggle}
          >
            {p.upload.open ? copy.uploadClose : copy.uploadOpen}
          </Button>
          <div id={uploadId} hidden={!p.upload.open}>
            {p.upload.open && <LoungeUploadForm {...p.upload} full={v.full} />}
          </div>
        </section>
      ) : (
        <p className="text-label text-text-secondary">{copy.checkInToListen}</p>
      )}

      <section className="flex flex-col gap-2">
        <Button
          variant="tonal"
          data-mine-toggle
          aria-expanded={p.mine.open}
          aria-controls={mineId}
          onClick={p.mine.onToggle}
        >
          {p.mine.open ? copy.mineClose : copy.mineOpen}
        </Button>
        <div id={mineId} hidden={!p.mine.open}>
          {p.mine.open && <MineSection mine={p.mine} busy={p.busy} />}
        </div>
      </section>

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
      meta={(t) => uploadedByText(t.uploadedByName, t.uploadedByDeactivated, t.uploadedAt)}
    />
  );
}

function MineSection(p: { mine: LoungePanelViewProps["mine"]; busy: boolean }) {
  const { mine } = p;
  if (mine.status === "idle" || mine.status === "loading") {
    return <p className="text-label text-text-secondary">{pickerCopy.loading}</p>;
  }
  if (mine.status === "error") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-label text-danger">{pickerCopy.failed}</p>
        <Button variant="tonal" onClick={mine.onRetry}>
          {pickerCopy.retry}
        </Button>
      </div>
    );
  }
  const own = ownTracks(mine.tracks);
  if (own.length === 0) return <p className="text-label text-text-secondary">{copy.mineEmpty}</p>;
  return (
    <ul className="flex flex-col gap-1">
      {own.map((t) => (
        <OwnRow
          key={t.id}
          track={t}
          confirming={mine.confirmId === t.id}
          busy={p.busy}
          onAsk={() => mine.onAskDelete(t.id)}
          onCancel={mine.onCancelDelete}
          onDelete={() => mine.onDelete(t.id)}
        />
      ))}
    </ul>
  );
}

/** Escape cancels the confirm and must not close the surrounding modal dialog. */
export function cancelOnEscape(
  e: { key: string; preventDefault(): void; stopPropagation(): void },
  onCancel: () => void,
) {
  if (e.key !== "Escape") return;
  e.preventDefault();
  e.stopPropagation();
  onCancel();
}

function OwnRow(p: {
  track: MusicLibraryTrackDto;
  confirming: boolean;
  busy: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const t = p.track;
  const questionId = useId();
  const rowRef = useRef<HTMLLIElement>(null);
  const was = useRef(false);
  // Keep takes focus when the confirm opens; closing it without a delete returns focus to this row's Delete button.
  useEffect(() => {
    const at = (sel: string) =>
      rowRef.current?.querySelector(sel) as HTMLElement | null | undefined;
    if (p.confirming) at("[data-own-keep]")?.focus();
    else if (was.current) at("[data-own-track-id]")?.focus();
    was.current = p.confirming;
  }, [p.confirming]);
  const guard = (fn: () => void) => () => {
    if (!p.busy) fn();
  };
  return (
    <li ref={rowRef} className="flex flex-col gap-1 rounded-lg border border-border px-3 py-1">
      <span className={`text-label ${CLIP}`}>{t.title}</span>
      <Artist artist={t.artist} />
      <span className="break-words text-caption text-text-secondary">
        {uploadedByText(t.uploadedByName, t.uploadedByDeactivated, t.uploadedAt)}
      </span>
      {p.confirming ? (
        <div
          role="group"
          aria-labelledby={questionId}
          className="flex flex-col gap-2"
          onKeyDown={(e) => cancelOnEscape(e, p.onCancel)}
        >
          <p id={questionId} className="break-words text-label">
            {musicCopy.delete.body(t.title)} {copy.deleteQueueNote}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              aria-disabled={p.busy || undefined}
              onClick={guard(p.onDelete)}
            >
              {musicCopy.delete.submit}
            </Button>
            <Button
              variant="tonal"
              data-own-keep
              aria-disabled={p.busy || undefined}
              onClick={guard(p.onCancel)}
            >
              {copy.deleteKeep}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="text"
          data-own-track-id={t.id}
          aria-label={copy.deleteOwnLabel(t.title)}
          aria-disabled={p.busy || undefined}
          className="min-h-11"
          onClick={guard(p.onAsk)}
        >
          {copy.deleteOwn}
        </Button>
      )}
    </li>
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
      mine={{
        open: m.mineOpen,
        onToggle: m.toggleMine,
        status: m.library.status,
        tracks: m.library.tracks,
        confirmId: m.confirmId,
        onAskDelete: m.setConfirmId,
        onCancelDelete: () => m.setConfirmId(null),
        onDelete: (id) => {
          const t = m.library.tracks.find((x) => x.id === id);
          if (!t) return;
          m.setConfirmId(null);
          void m.actions.deleteOwn(
            t,
            ownTracks(m.library.tracks).map((x) => x.id),
          );
        },
        onRetry: m.library.reload,
      }}
      upload={{
        open: m.uploadOpen,
        onToggle: m.toggleUpload,
        form: m.upload.form,
        error: m.upload.error,
        uploading: m.upload.uploading,
        cancelled: m.upload.cancelled,
        quota: m.library.memberQuota ?? null,
        onPick: m.upload.pick,
        onTitle: m.upload.onTitle,
        onArtist: m.upload.onArtist,
        onLicence: m.upload.onLicence,
        onSubmit: () => void m.upload.submit(),
        onCancel: m.upload.cancel,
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
