import { contentTypeFor, formatUploadedAt, titleFromFileName } from "@/lib/music/format";
import { MUSIC_LIMITS, type MusicLibraryTrackDto } from "@/lib/music/types";
import type { Tier } from "@/lib/tier";
import { validateTrackPatch, validateUploadQuery } from "@/lib/validate/music";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";

/** Only an Admin (the D86 grant arrives as tier admin) manages the library; the API enforces it (SYS-01). */
export const canManageMusic = (tier: Tier | null | undefined): boolean => tier === "admin";

export type MusicFilter = "shown" | "hidden";

/** A member upload from a Music Lounge (the `source` column, not the uploader's tier). */
export const isMemberUpload = (track: MusicLibraryTrackDto): boolean => track.source === "lounge";

export const visibleTracks = (
  tracks: readonly MusicLibraryTrackDto[],
  filter: MusicFilter,
  memberOnly = false,
) => tracks.filter((t) => t.hidden === (filter === "hidden") && (!memberOnly || isMemberUpload(t)));

export const tabCounts = (tracks: readonly MusicLibraryTrackDto[], memberOnly = false) => ({
  shown: visibleTracks(tracks, "shown", memberOnly).length,
  hidden: visibleTracks(tracks, "hidden", memberOnly).length,
});

export const uploaderLabel = (name: string | null): string =>
  name ?? musicCopy.list.unknownUploader;

/** "Uploaded by NAME on DATE", plus " · Deactivated" for a deactivated uploader (text, not colour). */
export const uploadedByText = (name: string | null, deactivated: boolean, iso: string): string =>
  musicCopy.list.uploadedBy(uploaderLabel(name), formatUploadedAt(iso)) +
  (deactivated ? ` · ${musicCopy.list.deactivatedMark}` : "");

export type StorageLevel = "ok" | "near" | "full";

export function storageLevel(used: number, limit: number): StorageLevel {
  const p = limit <= 0 ? 100 : (used / limit) * 100;
  return p >= 100 ? "full" : p >= 90 ? "near" : "ok";
}

export type UploadForm = {
  file: File | null;
  fileName: string;
  fileSize: number;
  /** A client pre-check refusal of the picked file; the server stays the authority. */
  fileProblem: "badType" | "tooLarge" | null;
  title: string;
  titleTouched: boolean;
  artist: string;
  licence: boolean;
};

export const emptyUploadForm = (): UploadForm => ({
  file: null,
  fileName: "",
  fileSize: 0,
  fileProblem: null,
  title: "",
  titleTouched: false,
  artist: "",
  licence: false,
});

/** Records the picked file; the title follows the file name until the user edits it. */
export function pickFile(
  form: UploadForm,
  file: File | undefined,
  opts: { mp3Only?: boolean } = {},
): UploadForm {
  if (!file) return { ...form, file: null, fileName: "", fileSize: 0, fileProblem: null };
  const fileProblem =
    contentTypeFor(file.name) === null ||
    (opts.mp3Only && contentTypeFor(file.name) !== "audio/mpeg")
      ? "badType"
      : file.size > MUSIC_LIMITS.fileBytes
        ? "tooLarge"
        : null;
  return {
    ...form,
    file,
    fileName: file.name,
    fileSize: file.size,
    fileProblem,
    title: form.titleTouched ? form.title : titleFromFileName(file.name),
  };
}

export const setTitle = (form: UploadForm, title: string): UploadForm => ({
  ...form,
  title,
  titleTouched: true,
});

export type UploadQuery = URLSearchParams;

/** Query of `POST /api/music/tracks`: artist only when set, licence only when ticked. */
export function uploadQuery(form: UploadForm): UploadQuery {
  const q = new URLSearchParams();
  q.set("title", form.title);
  if (form.artist.trim() !== "") q.set("artist", form.artist);
  if (form.licence) q.set("licence", "confirmed");
  return q;
}

export type GateReason = "busy" | "noFile" | "badType" | "tooLarge" | "full" | "title" | "licence";
export type UploadGate = { open: true } | { open: false; reason: GateReason };

export function uploadGate(
  form: UploadForm,
  ctx: { busy: boolean; usedBytes: number; limitBytes: number },
): UploadGate {
  const closed = (reason: GateReason): UploadGate => ({ open: false, reason });
  if (ctx.busy) return closed("busy");
  if (!form.file) return closed("noFile");
  if (form.fileProblem) return closed(form.fileProblem);
  if (ctx.usedBytes + form.fileSize > ctx.limitBytes) return closed("full");
  const q = validateUploadQuery(
    new URLSearchParams({
      title: form.title,
      licence: "confirmed",
      ...(form.artist.trim() ? { artist: form.artist } : {}),
    }),
  );
  if (!q.ok) return closed("title");
  if (!form.licence) return closed("licence");
  return { open: true };
}

/** The text for a refusal code: music wording first, then the shared API copy. Never shows the raw code. */
export const uploadErrorMessage = (code: string): string =>
  Object.hasOwn(musicCopy.errors, code) ? musicCopy.errors[code]! : apiErrorMessage(code);

export type UploadResult = { ok: true; value: unknown } | { ok: false; code: string };
export type UploadOutcome =
  | { kind: "saved" }
  | { kind: "cancelled" }
  | { kind: "message"; code: string; message: string };

export function uploadOutcome(result: UploadResult): UploadOutcome {
  if (result.ok) return { kind: "saved" };
  if (result.code === "cancelled") return { kind: "cancelled" };
  return { kind: "message", code: result.code, message: uploadErrorMessage(result.code) };
}

/** The text for a row action refusal (rename, hide, show): same wording rules as the upload. */
export const rowErrorMessage = (code: string): string => uploadErrorMessage(code);

export type RenameForm = { title: string; artist: string };

export const renameFormOf = (track: MusicLibraryTrackDto): RenameForm => ({
  title: track.title,
  artist: track.artist ?? "",
});

export type RenameReason = "unchanged" | "title" | "artist";
export type RenameGate = { open: true } | { open: false; reason: RenameReason };

/** The fields of a rename form that differ from the track, normalised as the server does (NFC, trimmed). */
export function renamePatch(
  track: MusicLibraryTrackDto,
  form: RenameForm,
): { title?: string; artist?: string } {
  const patch: { title?: string; artist?: string } = {};
  const title = validateTrackPatch({ title: form.title });
  const nextTitle = title.ok ? title.value.title : form.title;
  if (nextTitle !== undefined && nextTitle !== track.title) patch.title = nextTitle;
  const artist = validateTrackPatch({ artist: form.artist.trim() });
  const nextArtist = artist.ok ? (artist.value.artist ?? "") : form.artist.trim();
  if (nextArtist !== (track.artist ?? "")) patch.artist = nextArtist;
  return patch;
}

export function renameGate(track: MusicLibraryTrackDto, form: RenameForm): RenameGate {
  if (!validateTrackPatch({ title: form.title }).ok) return { open: false, reason: "title" };
  if (!validateTrackPatch({ artist: form.artist.trim() }).ok)
    return { open: false, reason: "artist" };
  if (Object.keys(renamePatch(track, form)).length === 0) {
    return { open: false, reason: "unchanged" };
  }
  return { open: true };
}

export type FocusTarget = { kind: "row"; id: string } | { kind: "list" };

/** Where focus goes when a row leaves its tab: the next row, else the previous one, else the list panel. */
export function focusTargetAfterLeave(
  tracks: readonly MusicLibraryTrackDto[],
  filter: MusicFilter,
  id: string,
  memberOnly = false,
): FocusTarget {
  const list = visibleTracks(tracks, filter, memberOnly);
  const i = list.findIndex((t) => t.id === id);
  const near = i < 0 ? undefined : (list[i + 1] ?? list[i - 1]);
  return near ? { kind: "row", id: near.id } : { kind: "list" };
}
