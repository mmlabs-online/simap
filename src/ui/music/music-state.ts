import { contentTypeFor, titleFromFileName } from "@/lib/music/format";
import { MUSIC_LIMITS, type MusicLibraryTrackDto } from "@/lib/music/types";
import type { Tier } from "@/lib/tier";
import { validateUploadQuery } from "@/lib/validate/music";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";

/** Only an Admin (the D86 grant arrives as tier admin) manages the library; the API enforces it (SYS-01). */
export const canManageMusic = (tier: Tier | null | undefined): boolean => tier === "admin";

export type MusicFilter = "shown" | "hidden";

export const visibleTracks = (tracks: readonly MusicLibraryTrackDto[], filter: MusicFilter) =>
  tracks.filter((t) => t.hidden === (filter === "hidden"));

export const tabCounts = (tracks: readonly MusicLibraryTrackDto[]) => ({
  shown: visibleTracks(tracks, "shown").length,
  hidden: visibleTracks(tracks, "hidden").length,
});

export const uploaderLabel = (name: string | null): string =>
  name ?? musicCopy.list.unknownUploader;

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
export function pickFile(form: UploadForm, file: File | undefined): UploadForm {
  if (!file) return { ...form, file: null, fileName: "", fileSize: 0, fileProblem: null };
  const fileProblem =
    contentTypeFor(file.name) === null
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
