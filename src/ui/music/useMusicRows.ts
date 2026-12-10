"use client";

import { useRef, useState } from "react";
import type { MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import type { MusicApi, MusicResult } from "./music-api";
import {
  focusTargetAfterLeave,
  renameFormOf,
  renameGate,
  renamePatch,
  rowErrorMessage,
  type FocusTarget,
  type MusicFilter,
  type RenameForm,
} from "./music-state";

export type RowOutcome =
  | { kind: "ok"; message: string; focus: FocusTarget }
  | { kind: "not_found"; message: string; focus: FocusTarget }
  | { kind: "error"; message: string; focus: FocusTarget };

/**
 * Runs one row action under the single row lock. Returns null when another action is running.
 * Reloads the library after `ok` and after `not_found` (the list is the source of truth); other refusals change nothing.
 */
export async function runRowAction(args: {
  lock: { current: string | null };
  id: string;
  run: () => Promise<MusicResult<unknown>>;
  reload: () => Promise<void>;
  okMessage: string;
  /** Where focus goes when the action succeeds and the row may have left the tab. */
  focusOnOk: FocusTarget;
}): Promise<RowOutcome | null> {
  if (args.lock.current !== null) return null;
  args.lock.current = args.id;
  try {
    const result = await args.run();
    const here: FocusTarget = { kind: "row", id: args.id };
    if (result.ok) {
      await args.reload();
      return { kind: "ok", message: args.okMessage, focus: args.focusOnOk };
    }
    const message = rowErrorMessage(result.code);
    if (result.code === "not_found") {
      await args.reload();
      return { kind: "not_found", message, focus: { kind: "list" } };
    }
    return { kind: "error", message, focus: here };
  } finally {
    args.lock.current = null;
  }
}

type Inputs = {
  api: MusicApi;
  reload: () => Promise<void>;
  tracks: readonly MusicLibraryTrackDto[];
  filter: MusicFilter;
  memberOnly?: boolean;
  setStatus: (message: string | null) => void;
};

/** Row actions: rename dialog state, hide/show, one action at a time, focus request after each. */
export function useMusicRows({
  api,
  reload,
  tracks,
  filter,
  memberOnly = false,
  setStatus,
}: Inputs) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{
    track: MusicLibraryTrackDto;
    form: RenameForm;
  } | null>(null);
  const [deleting, setDeleting] = useState<MusicLibraryTrackDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ n: number; target: FocusTarget } | null>(null);
  const lock = useRef<string | null>(null);
  const seq = useRef(0);
  const requestFocus = (target: FocusTarget) =>
    setFocusRequest((cur) => ({ n: (cur?.n ?? 0) + 1, target }));

  const run = async (
    track: MusicLibraryTrackDto,
    call: () => Promise<MusicResult<unknown>>,
    okMessage: string,
    focusOnOk: FocusTarget,
  ) => {
    if (lock.current !== null) return null;
    setPendingId(track.id);
    const outcome = await runRowAction({
      lock,
      id: track.id,
      run: call,
      reload,
      okMessage,
      focusOnOk,
    });
    setPendingId(null);
    return outcome;
  };

  const openRename = (track: MusicLibraryTrackDto) => {
    seq.current++;
    setError(null);
    setStatus(null);
    setRenaming({ track, form: renameFormOf(track) });
  };
  const closeRename = () => {
    if (lock.current !== null && renaming && lock.current === renaming.track.id) return;
    seq.current++;
    setError(null);
    if (renaming) requestFocus({ kind: "row", id: renaming.track.id });
    setRenaming(null);
  };

  const submitRename = async () => {
    if (!renaming || !renameGate(renaming.track, renaming.form).open) return;
    const { track, form } = renaming;
    const id = ++seq.current;
    setError(null);
    setStatus(null);
    const outcome = await run(
      track,
      () => api.rename(track.id, renamePatch(track, form)),
      musicCopy.rows.renamed,
      { kind: "row", id: track.id },
    );
    if (!outcome || id !== seq.current) return;
    if (outcome.kind === "error") return setError(outcome.message);
    setRenaming(null);
    setStatus(outcome.message);
    requestFocus(outcome.focus);
  };

  const toggleHidden = async (track: MusicLibraryTrackDto) => {
    const hide = !track.hidden;
    setStatus(null);
    const outcome = await run(
      track,
      () => api.setHidden(track.id, hide),
      hide ? musicCopy.rows.hidden : musicCopy.rows.shown,
      focusTargetAfterLeave(tracks, filter, track.id, memberOnly),
    );
    if (!outcome) return;
    setStatus(outcome.message);
    requestFocus(outcome.focus);
  };

  const openDelete = (track: MusicLibraryTrackDto) => {
    if (lock.current !== null) return;
    seq.current++;
    setError(null);
    setStatus(null);
    setDeleting(track);
  };
  const closeDelete = () => {
    if (lock.current !== null && deleting && lock.current === deleting.id) return;
    seq.current++;
    setError(null);
    if (deleting) requestFocus({ kind: "row", id: deleting.id });
    setDeleting(null);
  };
  const submitDelete = async () => {
    if (!deleting) return;
    const track = deleting;
    const id = ++seq.current;
    setError(null);
    setStatus(null);
    const outcome = await run(
      track,
      () => api.remove(track.id),
      musicCopy.rows.deleted,
      focusTargetAfterLeave(tracks, filter, track.id, memberOnly),
    );
    if (!outcome || id !== seq.current) return;
    if (outcome.kind === "error") return setError(outcome.message);
    setDeleting(null);
    setStatus(outcome.message);
    requestFocus(outcome.focus);
  };

  return {
    pendingId,
    renaming,
    deleting,
    error,
    focusRequest,
    openRename,
    closeRename,
    submitRename,
    toggleHidden,
    openDelete,
    closeDelete,
    submitDelete,
    onTitle: (title: string) => setRenaming((r) => (r ? { ...r, form: { ...r.form, title } } : r)),
    onArtist: (artist: string) =>
      setRenaming((r) => (r ? { ...r, form: { ...r.form, artist } } : r)),
  };
}
