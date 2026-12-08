"use client";

import { useCallback, useMemo, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { useSession } from "../session";
import { createMusicApi } from "./music-api";
import { canManageMusic, type MusicFilter } from "./music-state";
import { MusicView } from "./MusicView";
import { UploadDialog } from "./UploadDialog";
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
