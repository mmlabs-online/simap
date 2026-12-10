import "server-only";
import { randomUUID } from "node:crypto";
import type { LoungeUploadDto } from "@/lib/music/types";
import type { DriveGetter } from "@/server/drive/image-flow";
import type { OrgScope } from "@/server/http/org-scope";
import { refundQueueCharge } from "@/server/points/music-charge";
import { findUploadReplay, uploadMemberTrack, type LibraryResult } from "./library";
import { appendUploadedTrack, type UploadReservation } from "./lounge";
import { getLounge, type LoungeStore } from "./lounge-store";
import { getPlayback, type PlaybackDeps } from "./playback-store";
import { uploadTrackId } from "./upload-id";

type Db = Parameters<typeof uploadMemberTrack>[0];

/**
 * A re-sent lounge upload (same `requestId`, D168), looked up before the Drive write: the stored track when this member
 * already uploaded under that id, with `deleted` when it was deleted since; null when there is none.
 */
export function replayLoungeUpload(db: Db, scope: OrgScope, sub: string, requestId: string) {
  return findUploadReplay(db, scope, sub, uploadTrackId(scope.orgId, sub, requestId));
}

/**
 * PRE-15 member upload, after the preflight and the audio checks: stores the track in the library (Drive, then one
 * transaction that also writes the PTS-12 charge), then appends it to the lounge queue as the member's item. A separate
 * module because `library.ts` already imports `lounge.ts`. The caller releases the reservation on every exit (a repeat
 * release is harmless). `state` is null when the room stopped being a lounge meanwhile: the track is then in the
 * library only and the queue price is refunded (the upload price is not, OQ-195). `replay` is true when the request id
 * had already stored its track: nothing is charged or appended, and the caller answers 200.
 */
export async function uploadToLounge(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  sub: string,
  roomId: string,
  reservation: UploadReservation,
  t: { bytes: Uint8Array; durationMs: number; title: string; artist: string | null },
  opts: { requestId: string | null; expectedPrice: number | null } = {
    requestId: null,
    expectedPrice: null,
  },
  deps: PlaybackDeps = getPlayback(),
  lounge: LoungeStore = getLounge(),
): Promise<LibraryResult<LoungeUploadDto & { replay: boolean }>> {
  const itemId = randomUUID();
  const stored = await uploadMemberTrack(db, drive, scope, sub, t, {
    ...(opts.requestId !== null && { id: uploadTrackId(scope.orgId, sub, opts.requestId) }),
    charge: {
      memberId: reservation.member.id,
      ref: opts.requestId ?? randomUUID(),
      expectedPrice: opts.expectedPrice,
    },
  });
  if (!stored.ok) return stored;
  const { dto, replay, paidQueue } = stored.value;
  const track = {
    ...dto,
    uploadedByName: reservation.member.displayName,
    uploadedByDeactivated: false,
    mine: true,
  };
  if (replay) return { ok: true, value: { track, state: null, replay: true } };
  const refund = () =>
    paidQueue > 0
      ? refundQueueCharge(db, scope, {
          memberId: reservation.member.id,
          itemId,
          amount: paidQueue,
          reason: dto.title,
        })
      : Promise.resolve();
  let queued;
  try {
    queued = await appendUploadedTrack(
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
      { id: itemId, paid: paidQueue },
      deps,
      lounge,
    );
  } catch (err) {
    await refund();
    throw err;
  }
  if (!queued.ok || !queued.value.queued) await refund();
  return {
    ok: true,
    value: { track, state: queued.ok ? queued.value.state : null, replay: false },
  };
}
