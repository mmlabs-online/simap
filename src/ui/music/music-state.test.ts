import { describe, expect, it } from "vitest";
import type { MusicLibraryTrackDto } from "@/lib/music/types";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { validateUploadQuery } from "@/lib/validate/music";
import { apiCopy } from "../copy/api";
import { musicCopy } from "../copy/music";
import {
  canManageMusic,
  emptyUploadForm,
  focusTargetAfterLeave,
  isMemberUpload,
  pickFile,
  renameFormOf,
  renameGate,
  renamePatch,
  rowErrorMessage,
  setTitle,
  storageLevel,
  tabCounts,
  uploadErrorMessage,
  uploadGate,
  uploadOutcome,
  uploadQuery,
  uploaderLabel,
  uploadedByText,
  visibleTracks,
  type UploadForm,
} from "./music-state";

const GB = 1024 ** 3;
const track = (id: string, hidden: boolean): MusicLibraryTrackDto => ({
  id,
  title: id,
  artist: null,
  format: "mp3",
  durationMs: 1000,
  sizeBytes: 1,
  uploadedBy: "s",
  uploadedAt: "2026-03-05T17:30:00Z",
  hidden,
  uploadedByName: null,
  uploadedByDeactivated: false,
  source: "admin",
});
const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);
const ctx = { busy: false, usedBytes: 0, limitBytes: GB };
const ready = (over: Partial<UploadForm> = {}): UploadForm => ({
  ...pickFile(emptyUploadForm(), file("Song.mp3")),
  licence: true,
  ...over,
});

describe("music-state", () => {
  it("canManageMusic: admin only", () => {
    expect(canManageMusic("admin")).toBe(true);
    for (const t of ["manager", "user", null, undefined] as const)
      expect(canManageMusic(t)).toBe(false);
  });
  it("visibleTracks and tabCounts", () => {
    const all = [track("a", false), track("b", true), track("c", false)];
    expect(visibleTracks(all, "shown").map((t) => t.id)).toEqual(["a", "c"]);
    expect(visibleTracks(all, "hidden").map((t) => t.id)).toEqual(["b"]);
    expect(tabCounts(all)).toEqual({ shown: 2, hidden: 1 });
    expect(tabCounts([])).toEqual({ shown: 0, hidden: 0 });
  });
  it("memberOnly: combines with the tab, counts follow, isMemberUpload reads source only", () => {
    const m = (id: string, hidden: boolean) => ({
      ...track(id, hidden),
      source: "lounge" as const,
    });
    const all = [track("a", false), m("b", false), m("c", true), track("d", true)];
    expect(visibleTracks(all, "shown", true).map((t) => t.id)).toEqual(["b"]);
    expect(visibleTracks(all, "hidden", true).map((t) => t.id)).toEqual(["c"]);
    expect(tabCounts(all, true)).toEqual({ shown: 1, hidden: 1 });
    expect(tabCounts(all)).toEqual({ shown: 2, hidden: 2 });
    expect(isMemberUpload(m("x", false))).toBe(true);
    expect(isMemberUpload(track("y", false))).toBe(false);
    const l = [track("a", false), m("b", false), track("e", false), m("f", false)];
    expect(focusTargetAfterLeave(l, "shown", "b", true)).toEqual({ kind: "row", id: "f" });
    expect(focusTargetAfterLeave(l, "shown", "f", true)).toEqual({ kind: "row", id: "b" });
  });
  it("storageLevel", () => {
    expect(storageLevel(0.899 * GB, GB)).toBe("ok");
    expect(storageLevel(0.9 * GB, GB)).toBe("near");
    expect(storageLevel(GB, GB)).toBe("full");
  });
  it("uploadedByText: name, null name, deactivated mark, UTC+7 date", () => {
    const iso = "2026-03-05T17:30:00Z";
    expect(uploadedByText("Nguyễn Văn Ánh", false, iso)).toBe(
      "Uploaded by Nguyễn Văn Ánh on 06 Mar 2026, 00:30",
    );
    expect(uploadedByText(null, false, iso)).toBe(
      "Uploaded by a former member on 06 Mar 2026, 00:30",
    );
    expect(uploadedByText("An", true, iso)).toBe(
      "Uploaded by An on 06 Mar 2026, 00:30 · Deactivated",
    );
  });
  it("uploaderLabel", () => {
    expect(uploaderLabel("Nguyễn Văn Ánh")).toBe("Nguyễn Văn Ánh");
    expect(uploaderLabel(null)).toBe(musicCopy.list.unknownUploader);
  });
  it("pickFile: default title, typed title kept, refused type and size recorded", () => {
    const a = pickFile(emptyUploadForm(), file("First.mp3"));
    expect(a.title).toBe("First");
    const typed = setTitle(a, "Mine");
    expect(pickFile(typed, file("Second.mp3")).title).toBe("Mine");
    expect(pickFile(a, file("Second.mp3")).title).toBe("Second");
    expect(pickFile(emptyUploadForm(), file("a.wav")).fileProblem).toBe("badType");
    expect(pickFile(emptyUploadForm(), file("a.mp3", MUSIC_LIMITS.fileBytes + 1)).fileProblem).toBe(
      "tooLarge",
    );
    expect(
      pickFile(emptyUploadForm(), file("a.mp3", MUSIC_LIMITS.fileBytes)).fileProblem,
    ).toBeNull();
    expect(apiCopy.errors.audio_too_large).toContain("15 MB");
    expect(musicCopy.upload.blocked.tooLarge).toContain("15 MB");
    expect(pickFile(a, undefined).file).toBeNull();
  });
  it("uploadGate: each closed reason and open", () => {
    expect(uploadGate(ready(), ctx)).toEqual({ open: true });
    const reason = (f: UploadForm, c = ctx) => {
      const g = uploadGate(f, c);
      return g.open ? "open" : g.reason;
    };
    expect(reason(ready(), { ...ctx, busy: true })).toBe("busy");
    expect(reason(emptyUploadForm())).toBe("noFile");
    expect(
      reason({ ...ready(), ...pickFile(emptyUploadForm(), file("a.wav")), licence: true }),
    ).toBe("badType");
    expect(reason(ready({ fileProblem: "tooLarge" }))).toBe("tooLarge");
    expect(reason(ready(), { ...ctx, usedBytes: GB - 5 })).toBe("full");
    expect(reason(ready({ title: "   " }))).toBe("title");
    expect(reason(ready({ licence: false }))).toBe("licence");
  });
  it("uploadQuery: encodes the title, omits a blank artist, licence only when ticked", () => {
    const f = ready({ title: "Ánh & Co, Vol 1", artist: "  " });
    const q = uploadQuery(f);
    expect(q.has("artist")).toBe(false);
    expect(q.toString()).toContain("title=%C3%81nh+%26+Co%2C+Vol+1");
    expect(validateUploadQuery(q)).toMatchObject({ ok: true, value: { title: "Ánh & Co, Vol 1" } });
    expect(uploadQuery(ready({ artist: "Band" })).get("artist")).toBe("Band");
    expect(uploadQuery(ready({ licence: false })).has("licence")).toBe(false);
  });
  it("uploadErrorMessage: one message per code, never the raw code", () => {
    for (const code of [
      "audio_too_large",
      "audio_too_long",
      "audio_invalid",
      "library_full",
      "licence_not_confirmed",
      "invalid_option",
      "not_allowed",
      "drive_error",
      "unavailable",
      "unauthenticated",
      "something_new",
    ]) {
      const m = uploadErrorMessage(code);
      expect(m.length).toBeGreaterThan(5);
      expect(m).not.toContain(code);
    }
    expect(uploadErrorMessage("something_new")).toBe(uploadErrorMessage("internal"));
    expect(uploadErrorMessage("library_full")).toContain("1 GB");
    expect(uploadErrorMessage("constructor")).toBe(uploadErrorMessage("internal"));
  });
  it("uploadOutcome", () => {
    expect(uploadOutcome({ ok: true, value: {} })).toEqual({ kind: "saved" });
    expect(uploadOutcome({ ok: false, code: "cancelled" })).toEqual({ kind: "cancelled" });
    expect(uploadOutcome({ ok: false, code: "audio_too_long" })).toMatchObject({
      kind: "message",
      code: "audio_too_long",
    });
  });
});

describe("rename", () => {
  const t: MusicLibraryTrackDto = { ...track("t1", false), title: "Song", artist: "Band" };
  const form = (title: string, artist = "Band") => ({ title, artist });
  it("renameGate: unchanged, title and artist problems, changed", () => {
    expect(renameGate(t, renameFormOf(t))).toEqual({ open: false, reason: "unchanged" });
    expect(renameGate(t, form("  Song  "))).toEqual({ open: false, reason: "unchanged" });
    expect(renameGate(t, form(""))).toEqual({ open: false, reason: "title" });
    expect(renameGate(t, form("   "))).toEqual({ open: false, reason: "title" });
    expect(renameGate(t, form("x".repeat(101)))).toEqual({ open: false, reason: "title" });
    expect(renameGate(t, form("x".repeat(100)))).toEqual({ open: true });
    expect(renameGate(t, form("Song", "a".repeat(101)))).toEqual({ open: false, reason: "artist" });
    expect(renameGate(t, form("New"))).toEqual({ open: true });
  });
  it("renameGate counts a decomposed title as NFC", () => {
    const decomposed = "A\u0301nh"; // "Ánh"
    const nfc = "\u00c1nh";
    expect(renameGate({ ...t, title: nfc }, form(decomposed))).toEqual({
      open: false,
      reason: "unchanged",
    });
    expect(renameGate(t, form(decomposed.repeat(34)))).toEqual({ open: false, reason: "title" });
  });
  it("renamePatch: only changed fields, trimmed, artist cleared to empty", () => {
    expect(renamePatch(t, form("  New  "))).toEqual({ title: "New" });
    expect(renamePatch(t, form("Song", "Other"))).toEqual({ artist: "Other" });
    expect(renamePatch(t, form("Song", "  "))).toEqual({ artist: "" });
    expect(renamePatch({ ...t, artist: null }, form("Song", ""))).toEqual({});
  });
  it("focusTargetAfterLeave: next row, else previous, else the list", () => {
    const l = [track("a", false), track("b", false), track("c", false), track("h", true)];
    expect(focusTargetAfterLeave(l, "shown", "b")).toEqual({ kind: "row", id: "c" });
    expect(focusTargetAfterLeave(l, "shown", "c")).toEqual({ kind: "row", id: "b" });
    expect(focusTargetAfterLeave(l, "hidden", "h")).toEqual({ kind: "list" });
    expect(focusTargetAfterLeave(l, "shown", "zzz")).toEqual({ kind: "list" });
  });
  it("rowErrorMessage: music and API wording, never the raw code", () => {
    expect(rowErrorMessage("not_found")).toBe(
      "This track no longer exists. The list was refreshed.",
    );
    for (const code of [
      "invalid_option",
      "unavailable",
      "not_allowed",
      "unauthenticated",
      "weird",
    ]) {
      const m = rowErrorMessage(code);
      expect(m).not.toBe("");
      expect(m).not.toContain(code);
    }
    expect(rowErrorMessage("weird")).toBe(rowErrorMessage("internal"));
  });
});

describe("pickFile mp3Only", () => {
  const pick = (name: string, mp3Only?: boolean) =>
    pickFile(emptyUploadForm(), new File([new Uint8Array(1)], name), { mp3Only }).fileProblem;
  it("pickFile mp3Only: .mp3 ok, .m4a/.mp4/no extension badType, upper-case .MP3 ok; default still accepts .m4a", () => {
    expect(pick("a.mp3", true)).toBeNull();
    expect(pick("A.MP3", true)).toBeNull();
    expect(pick("a.m4a", true)).toBe("badType");
    expect(pick("a.mp4", true)).toBe("badType");
    expect(pick("noext", true)).toBe("badType");
    expect(pick("a.m4a")).toBeNull();
    expect(pick("a.mp4", false)).toBeNull();
  });
});
