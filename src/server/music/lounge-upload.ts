import "server-only";
import type { LoungeUploadDto } from "@/lib/music/types";
import type { DriveGetter } from "@/server/drive/image-flow";
import type { OrgScope } from "@/server/http/org-scope";
import { uploadMemberTrack, type LibraryResult } from "./library";
import { appendUploadedTrack, type UploadReservation } from "./lounge";
import { getLounge, type LoungeStore } from "./lounge-store";
import { getPlayback, type PlaybackDeps } from "./playback-store";

type Db = Parameters<typeof uploadMemberTrack>[0];

/**
 * PRE-15 member upload, after the preflight and the audio checks: stores the track in the library (Drive, then one
 * transaction), then appends it to the lounge queue as the member's item. A separate module because `library.ts`
 * already imports `lounge.ts`. The caller releases the reservation on every exit (a repeat release is harmless).
 * `state` is null when the room stopped being a lounge meanwhile: the track is then in the library only.
 */
export async function uploadToLounge(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  sub: string,
  roomId: string,
  reservation: UploadReservation,
  t: { bytes: Uint8Array; durationMs: number; title: string; artist: string | null },
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LibraryResult<LoungeUploadDto>> {
  const stored = await uploadMemberTrack(db, drive, scope, sub, t);
  if (!stored.ok) return stored;
  const dto = stored.value;
  const queued = await appendUploadedTrack(
    db,
    scope,
    roomId,
    reservation,
    {
      id: dto.id,
      title: dto.title,
      artist: dto.artist,
      durationMs: dto.durationMs,
      uploadedAt: dto.uploadedAt,
    },
    deps,
    lounge,
  );
  const state = queued.ok ? queued.value : null;
  return {
    ok: true,
    value: {
      track: {
        ...dto,
        uploadedByName: reservation.member.displayName,
        uploadedByDeactivated: false,
        mine: true,
      },
      state,
    },
  };
}
