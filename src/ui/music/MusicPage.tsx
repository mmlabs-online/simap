"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { useSession } from "../session";
import { createMusicApi } from "./music-api";
import { canManageMusic, type MusicFilter } from "./music-state";
import { DeleteDialog } from "./DeleteDialog";
import { MusicView } from "./MusicView";
import { RenameDialog } from "./RenameDialog";
import { UploadDialog } from "./UploadDialog";
import { useMusicRows } from "./useMusicRows";
import { useMusicUpload } from "./useMusicUpload";
import type { MusicLibraryDto } from "@/lib/music/types";

const noop = () => {};

/** Music page. Below Admin it shows the no-access message and mounts no data hook. */
export function MusicPage() {
  const session = useSession();
  if (!canManageMusic(session?.tier)) {
    return (
      <MusicView
        access="forbidden"
        state={{ status: "loading" }}
        filter="shown"
        status={null}
        onFilter={noop}
        onRetry={noop}
        onUpload={noop}
        pendingId={null}
        onRename={noop}
        onToggleHidden={noop}
        onDelete={noop}
        memberOnly={false}
        onMemberOnly={noop}
      />
    );
  }
  return <MusicLoaded />;
}

function MusicLoaded() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createMusicApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.load);
  const [filter, setFilter] = useState<MusicFilter>("shown");
  const [memberOnly, setMemberOnly] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const library = loaded.status === "ready" ? (loaded.data as MusicLibraryDto) : null;
  const reload = useCallback(async () => {
    await loaded.reload();
  }, [loaded.reload]);
  const upload = useMusicUpload({
    api,
    reload,
    usedBytes: library?.usedBytes ?? 0,
    limitBytes: library?.limitBytes ?? 0,
    setStatus,
  });
  const rows = useMusicRows({
    api,
    reload,
    tracks: library?.tracks ?? [],
    filter,
    memberOnly,
    setStatus,
  });

  // Move focus after a row action, once the reloaded list has rendered.
  const focusRequest = rows.focusRequest;
  useEffect(() => {
    if (!focusRequest) return;
    const { target } = focusRequest;
    const el =
      target.kind === "row"
        ? document.querySelector<HTMLElement>(`[data-track-action="${CSS.escape(target.id)}"]`)
        : null;
    (el ?? document.querySelector<HTMLElement>("[data-music-list]"))?.focus();
  }, [focusRequest]);

  return (
    <>
      <MusicView
        access="ok"
        state={
          library
            ? { status: "ready", library }
            : loaded.status === "error"
              ? { status: "error", errorCode: loaded.errorCode ?? "internal" }
              : { status: "loading" }
        }
        filter={filter}
        status={status}
        onFilter={setFilter}
        onRetry={() => void loaded.reload()}
        onUpload={upload.open}
        pendingId={rows.pendingId}
        onRename={rows.openRename}
        onToggleHidden={(t) => void rows.toggleHidden(t)}
        onDelete={rows.openDelete}
        memberOnly={memberOnly}
        onMemberOnly={setMemberOnly}
      />
      <DeleteDialog
        track={rows.deleting}
        error={rows.error}
        deleting={rows.pendingId !== null && rows.pendingId === rows.deleting?.id}
        onClose={rows.closeDelete}
        onSubmit={() => void rows.submitDelete()}
      />
      <RenameDialog
        state={rows.renaming}
        error={rows.error}
        saving={rows.pendingId !== null && rows.pendingId === rows.renaming?.track.id}
        onClose={rows.closeRename}
        onSubmit={() => void rows.submitRename()}
        onTitle={rows.onTitle}
        onArtist={rows.onArtist}
      />
      <UploadDialog
        form={upload.form}
        error={upload.error}
        uploading={upload.uploading}
        cancelled={upload.cancelled}
        usedBytes={library?.usedBytes ?? 0}
        limitBytes={library?.limitBytes ?? 0}
        onClose={upload.close}
        onSubmit={() => void upload.submit()}
        onPick={upload.pick}
        onTitle={upload.onTitle}
        onArtist={upload.onArtist}
        onLicence={upload.onLicence}
      />
    </>
  );
}
