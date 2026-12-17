import { describe, expect, it, vi } from "vitest";
import {
  commitPhoto,
  discardPhoto,
  photoDirty,
  shownPhotoUrl,
  stagePhoto,
  stageRemove,
  type PhotoDraft,
} from "./photo-draft";

const bytes = new Uint8Array([1, 2, 3]);
const ok = { ok: true as const, bytes, type: "jpeg" as const };
const replace = (preview: string): PhotoDraft => ({
  kind: "replace",
  bytes,
  type: "jpeg",
  preview,
});
const none: PhotoDraft = { kind: "none" };

describe("photo draft", () => {
  it("stagePhoto ok: replace + preview, returns the previous preview to revoke", () => {
    const create = vi.fn(() => "blob:new");
    const s = stagePhoto(replace("blob:old"), ok, create);
    expect(s.draft).toEqual(replace("blob:new"));
    expect(s.revoke).toEqual(["blob:old"]);
    expect(stagePhoto(none, ok, create).revoke).toEqual([]);
  });
  it("stagePhoto error: draft unchanged and the code is returned", () => {
    const prev = replace("blob:old");
    const create = vi.fn();
    const s = stagePhoto(prev, { ok: false, code: "read_failed" }, create);
    expect(s).toEqual({ draft: prev, revoke: [], code: "read_failed" });
    expect(create).not.toHaveBeenCalled();
  });
  it("stageRemove: pending removal with a saved photo; only a pending photo is just dropped", () => {
    expect(stageRemove(none, true)).toEqual({ draft: { kind: "remove" }, revoke: [] });
    expect(stageRemove(replace("blob:p"), true)).toEqual({
      draft: { kind: "remove" },
      revoke: ["blob:p"],
    });
    expect(stageRemove(replace("blob:p"), false)).toEqual({ draft: none, revoke: ["blob:p"] });
  });
  it("discardPhoto: none and the preview is revoked", () => {
    expect(discardPhoto(replace("blob:p"))).toEqual({ draft: none, revoke: ["blob:p"] });
    expect(discardPhoto({ kind: "remove" })).toEqual({ draft: none, revoke: [] });
  });
  it("shownPhotoUrl: preview, null for a pending removal, else the saved URL", () => {
    expect(shownPhotoUrl(replace("blob:p"), "blob:s")).toBe("blob:p");
    expect(shownPhotoUrl({ kind: "remove" }, "blob:s")).toBeNull();
    expect(shownPhotoUrl(none, "blob:s")).toBe("blob:s");
    expect(shownPhotoUrl(none, null)).toBeNull();
  });
  it("photoDirty", () => {
    expect(photoDirty(none)).toBe(false);
    expect(photoDirty({ kind: "remove" })).toBe(true);
    expect(photoDirty(replace("x"))).toBe(true);
  });
  it("commitPhoto calls save or remove once; failure keeps the draft; none makes no call", async () => {
    const save = vi.fn(async () => ({ ok: true as const }));
    const remove = vi.fn(async () => ({ ok: true as const }));
    expect(await commitPhoto(none, { save, remove })).toEqual({
      ok: true,
      draft: none,
      revoke: [],
    });
    expect(save).not.toHaveBeenCalled();
    expect(await commitPhoto(replace("blob:p"), { save, remove })).toEqual({
      ok: true,
      draft: none,
      revoke: ["blob:p"],
    });
    expect(save).toHaveBeenCalledWith(bytes, "jpeg");
    await commitPhoto({ kind: "remove" }, { save, remove });
    expect(remove).toHaveBeenCalledTimes(1);
    const bad = vi.fn(async () => ({ ok: false as const, code: "image_changed" }));
    const d = replace("blob:p");
    expect(await commitPhoto(d, { save: bad, remove })).toEqual({
      ok: false,
      code: "image_changed",
      draft: d,
    });
  });
});
