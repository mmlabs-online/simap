import { PHOTO_MIME, type PhotoType } from "@/lib/validate/photo";
import type { PhotoApi } from "./photo-api";
import { preparePhoto, type PhotoCheck } from "./profile-photo";

export type OwnPhotoSnapshot = { status: "loading" | "ready" | "failed"; url: string | null };
export type PhotoAction = { ok: true } | { ok: false; code: string };
export type PhotoActor = () => Promise<PhotoAction>;

/**
 * The member's own photo as one blob URL. A sequence number drops a stale GET; the store never refetches after a
 * change (it uses the bytes it just sent). `dispose` revokes the URL and silences later results.
 */
export function createOwnPhotoStore({
  api,
  create,
  revoke,
  onChange,
  prepare = preparePhoto,
}: {
  api: Pick<PhotoApi, "get" | "put" | "remove">;
  create: (b: Blob) => string;
  revoke: (url: string) => void;
  onChange: () => void;
  prepare?: (file: Blob) => Promise<PhotoCheck>;
}) {
  let state: OwnPhotoSnapshot = { status: "loading", url: null };
  let seq = 0;
  let disposed = false;

  function swap(status: OwnPhotoSnapshot["status"], url: string | null) {
    const old = state.url;
    state = { status, url };
    onChange();
    if (old) revoke(old);
  }

  /** Puts prepared bytes and swaps the shown URL for them (Save changes commits a staged photo, SIM-225). */
  async function saveBytes(bytes: Uint8Array<ArrayBuffer>, type: PhotoType): Promise<PhotoAction> {
    const r = await api.put(bytes, type);
    if (!r.ok) return { ok: false, code: r.code };
    if (!disposed) {
      seq += 1;
      swap("ready", create(new Blob([bytes], { type: PHOTO_MIME[type] })));
    }
    return { ok: true };
  }

  return {
    snapshot: () => state,
    async load() {
      const mine = ++seq;
      state = { ...state, status: "loading" };
      const r = await api.get();
      if (disposed || seq !== mine) return;
      if (!r.ok) swap("failed", null);
      else swap("ready", r.value ? create(r.value) : null);
    },
    save: saveBytes,
    async upload(file: Blob, onUploading?: () => void): Promise<PhotoAction> {
      const check = await prepare(file);
      if (!check.ok) return { ok: false, code: check.code };
      onUploading?.();
      return saveBytes(check.bytes, check.type);
    },
    async remove(): Promise<PhotoAction> {
      const r = await api.remove();
      if (!r.ok) return { ok: false, code: r.code };
      if (!disposed) {
        seq += 1;
        swap("ready", null);
      }
      return { ok: true };
    },
    dispose() {
      disposed = true;
      if (state.url) revoke(state.url);
      state = { status: state.status, url: null };
    },
  };
}

export type OwnPhotoStore = ReturnType<typeof createOwnPhotoStore>;
