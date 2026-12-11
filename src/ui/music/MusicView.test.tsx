import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MusicLibraryDto, MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { MusicView, type MusicViewProps } from "./MusicView";

const GB = 1024 ** 3;
const track = (over: Partial<MusicLibraryTrackDto> = {}): MusicLibraryTrackDto => ({
  id: "t1",
  title: "Morning Song",
  artist: "The Band",
  format: "mp3",
  durationMs: 225_000,
  sizeBytes: 3 * 1024 * 1024,
  uploadedBy: "sub",
  uploadedAt: "2026-03-05T17:30:00Z",
  hidden: false,
  uploadedByName: "Nguyễn Văn Ánh",
  uploadedByDeactivated: false,
  source: "admin",
  ...over,
});
const lib = (tracks: MusicLibraryTrackDto[], usedBytes = 0): MusicLibraryDto => ({
  tracks,
  usedBytes,
  limitBytes: GB,
});
const noop = () => {};
const render = (over: Partial<MusicViewProps> = {}) =>
  renderToStaticMarkup(
    <MusicView
      access="ok"
      state={{ status: "ready", library: lib([]) }}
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
      {...over}
    />,
  );
const ready = (library: MusicLibraryDto, filter: "shown" | "hidden" = "shown") =>
  render({ state: { status: "ready", library }, filter });
const uploadBtn = (html: string) =>
  html.match(/<button[^>]*>(?:(?!<\/button>).)*Upload track<\/button>/)?.[0] ?? "";

describe("MusicView", () => {
  it("forbidden: no-access card, no Upload button, no list", () => {
    const html = render({ access: "forbidden" });
    expect(html).toContain(musicCopy.noAccess);
    expect(html).not.toContain(musicCopy.upload.open);
    expect(html).not.toContain("<ul");
  });
  it("loading is aria-busy; error has the message and Retry; empty copy per tab", () => {
    expect(render({ state: { status: "loading" } })).toContain('aria-busy="true"');
    const err = render({ state: { status: "error", errorCode: "unavailable" } });
    expect(err).toContain('role="alert"');
    expect(err).toContain(musicCopy.retry);
    expect(ready(lib([]))).toContain(musicCopy.list.emptyShown);
    expect(ready(lib([track()]), "hidden")).toContain(musicCopy.list.emptyHidden);
  });
  it("storage bar: progressbar values, visible text, near-full warning, full disables Upload", () => {
    const html = ready(lib([], 312 * 1024 ** 2));
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="327155712"/);
    expect(html).toContain('aria-valuemax="1073741824"');
    expect(html).toContain("312.0 MB of 1 GB used");
    expect(html).not.toContain(musicCopy.storage.near);
    expect(uploadBtn(html)).not.toContain('disabled=""');
    expect(ready(lib([], 0.95 * GB))).toContain(musicCopy.storage.near);
    const full = ready(lib([], GB));
    expect(full).toContain(musicCopy.storage.full);
    expect(uploadBtn(full)).toContain('disabled=""');
  });
  it("list shows the track fields and the uploader name", () => {
    const html = ready(lib([track()]));
    expect(html).toContain("Morning Song");
    expect(html).toContain("The Band");
    expect(html).toContain("3:45");
    expect(html).toContain("3 minutes 45 seconds");
    expect(html).toContain("3.0 MB");
    expect(html).toContain(">MP3<");
    expect(html).toContain("Uploaded by Nguyễn Văn Ánh on 06 Mar 2026, 00:30");
    expect(ready(lib([track({ artist: null, uploadedByName: null })]))).toContain(
      `Uploaded by ${musicCopy.list.unknownUploader}`,
    );
  });
  it("Hidden tab lists only hidden tracks with a Hidden badge; Shown tab none of them", () => {
    const l = lib([
      track({ id: "a", title: "Visible" }),
      track({ id: "b", title: "Secret", hidden: true }),
    ]);
    const shown = ready(l, "shown");
    expect(shown).toContain("Visible");
    expect(shown).not.toContain("Secret");
    const badge = `>${musicCopy.list.hiddenBadge}<`;
    expect(shown.split(badge)).toHaveLength(2); // the tab label only
    const hidden = ready(l, "hidden");
    expect(hidden).toContain("Secret");
    expect(hidden).not.toContain("Visible");
    expect(hidden.split(badge)).toHaveLength(3); // tab label and the badge
  });
  it("tab bar and live region", () => {
    const html = ready(lib([track()]), "shown");
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-live="polite"');
    expect(render({ status: "Track uploaded." })).toContain("Track uploaded.");
  });
  it("Shown row has Rename + Hide, Hidden row has Rename + Show, labelled with the title", () => {
    const l = lib([
      track({ id: "a", title: "Visible" }),
      track({ id: "b", title: "Secret", hidden: true }),
    ]);
    const shown = ready(l, "shown");
    expect(shown).toContain('aria-label="Rename Visible"');
    expect(shown).toContain('aria-label="Hide Visible"');
    expect(shown).not.toContain("Show Visible");
    expect(shown).toContain('data-track-action="a"');
    const hidden = ready(l, "hidden");
    expect(hidden).toContain('aria-label="Rename Secret"');
    expect(hidden).toContain('aria-label="Show Secret"');
    expect(hidden).not.toContain("Hide Secret");
  });
  it("deactivated uploader keeps the name with a text mark; a missing member row has no mark", () => {
    const d = ready(lib([track({ uploadedByDeactivated: true })]));
    expect(d).toContain("Nguyễn Văn Ánh");
    expect(d).toContain(`>${musicCopy.list.deactivatedMark}<`);
    const none = ready(lib([track({ uploadedByName: null })]));
    expect(none).toContain(musicCopy.list.unknownUploader);
    expect(none).not.toContain(`>${musicCopy.list.deactivatedMark}<`);
  });
  it("member upload badge, filter checkbox, filtered and empty states, Delete with labelled name", () => {
    const l = lib([
      track({ id: "a", title: "Sóng gió" }),
      track({ id: "b", title: "Lounge Song", source: "lounge" }),
    ]);
    const all = ready(l);
    expect(all.split(`>${musicCopy.list.memberUploadBadge}<`)).toHaveLength(2);
    expect(all).toContain(`aria-label="Delete Sóng gió"`);
    expect(all).toContain(`aria-label="Delete Lounge Song"`);
    expect(all).toMatch(/<label[^>]*><input type="checkbox"[^>]*\/>Member uploads only<\/label>/);
    const only = render({ state: { status: "ready", library: l }, memberOnly: true });
    expect(only).toContain("Lounge Song");
    expect(only).not.toContain("Sóng gió");
    expect(only).toContain('checked=""');
    const none = render({
      state: { status: "ready", library: lib([track()]) },
      memberOnly: true,
    });
    expect(none).toContain(musicCopy.list.emptyMembers);
  });
  it("row buttons are disabled while a row action runs", () => {
    const l = lib([track()]);
    const row = (html: string) =>
      html.match(/<button[^>]*aria-label="(?:Rename|Hide) [^"]*"[^>]*>/g)!;
    expect(row(ready(l)).every((b) => !b.includes('disabled=""'))).toBe(true);
    const busy = render({ state: { status: "ready", library: l }, pendingId: "t1" });
    expect(row(busy)).toHaveLength(2);
    expect(row(busy).every((b) => b.includes('disabled=""'))).toBe(true);
  });
  it("shows the hidden caption and a focusable list panel", () => {
    const html = ready(lib([]));
    expect(html).toContain(musicCopy.rows.hiddenCaption);
    expect(html).toMatch(/role="tabpanel"[^>]*tabindex="-1"/);
  });
});
