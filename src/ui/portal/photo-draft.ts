import type { PhotoType } from "@/lib/validate/photo";
import type { PhotoCheck } from "./profile-photo";

/** A photo change waiting for Save changes (SIM-225): nothing is uploaded or removed before then. */
export type PhotoDraft =
  | { kind: "none" }
  | { kind: "replace"; bytes: Uint8Array<ArrayBuffer>; type: PhotoType; preview: string }
  | { kind: "remove" };

export const NO_PHOTO_DRAFT: PhotoDraft = { kind: "none" };

/** The next draft and the preview URLs the caller must revoke. */
export type DraftStep = { draft: PhotoDraft; revoke: string[] };

const previewOf = (d: PhotoDraft): string[] => (d.kind === "replace" ? [d.preview] : []);

/** A prepared photo becomes the pending replacement; a failed check leaves the draft as it was. */
export function stagePhoto(
  prev: PhotoDraft,
  check: PhotoCheck,
  create: (bytes: Uint8Array<ArrayBuffer>, type: PhotoType) => string,
): DraftStep & { code?: string } {
  if (!check.ok) return { draft: prev, revoke: [], code: check.code };
  return {
    draft: {
      kind: "replace",
      bytes: check.bytes,
      type: check.type,
      preview: create(check.bytes, check.type),
    },
    revoke: previewOf(prev),
  };
}

/** Remove: pending removal when a saved photo exists, else it just drops the pending photo. */
export function stageRemove(prev: PhotoDraft, hasSaved: boolean): DraftStep {
  return { draft: hasSaved ? { kind: "remove" } : NO_PHOTO_DRAFT, revoke: previewOf(prev) };
}

export function discardPhoto(prev: PhotoDraft): DraftStep {
  return { draft: NO_PHOTO_DRAFT, revoke: previewOf(prev) };
}

/** What the avatar shows: the pending preview, nothing for a pending removal, else the saved photo. */
export function shownPhotoUrl(draft: PhotoDraft, savedUrl: string | null): string | null {
  if (draft.kind === "replace") return draft.preview;
  if (draft.kind === "remove") return null;
  return savedUrl;
}

export const photoDirty = (draft: PhotoDraft): boolean => draft.kind !== "none";

/** Runs the pending change once. On success the draft is cleared (revoke its preview); on failure it is kept. */
export async function commitPhoto(
  draft: PhotoDraft,
  io: {
    save: (
      bytes: Uint8Array<ArrayBuffer>,
      type: PhotoType,
    ) => Promise<{ ok: true } | { ok: false; code: string }>;
    remove: () => Promise<{ ok: true } | { ok: false; code: string }>;
  },
): Promise<({ ok: true } & DraftStep) | { ok: false; code: string; draft: PhotoDraft }> {
  if (draft.kind === "none") return { ok: true, draft, revoke: [] };
  const r = draft.kind === "replace" ? await io.save(draft.bytes, draft.type) : await io.remove();
  if (!r.ok) return { ok: false, code: r.code, draft };
  return { ok: true, draft: NO_PHOTO_DRAFT, revoke: previewOf(draft) };
}
