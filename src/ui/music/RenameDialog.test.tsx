import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { renameFormOf } from "./music-state";
import { RenameDialog, type RenameDialogProps } from "./RenameDialog";

const t: MusicLibraryTrackDto = {
  id: "t1",
  title: "Morning Song",
  artist: "The Band",
  format: "mp3",
  durationMs: 1000,
  sizeBytes: 10,
  uploadedBy: "sub",
  uploadedAt: "2026-03-05T17:30:00Z",
  hidden: false,
  uploadedByName: null,
  uploadedByDeactivated: false,
  source: "admin",
};
const noop = () => {};
const render = (over: Partial<RenameDialogProps> = {}) =>
  renderToStaticMarkup(
    <RenameDialog
      state={{ track: t, form: renameFormOf(t) }}
      error={null}
      saving={false}
      onClose={noop}
      onSubmit={noop}
      onTitle={noop}
      onArtist={noop}
      {...over}
    />,
  );
const submit = (html: string) => html.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? "";

describe("RenameDialog", () => {
  it("closed renders nothing", () => {
    expect(render({ state: null })).toBe("");
  });
  it("labelled title and artist fields, prefilled", () => {
    const html = render();
    expect(html).toContain(musicCopy.rename.titleLabel);
    expect(html).toContain(musicCopy.rename.artistLabel);
    expect(html).toContain('value="Morning Song"');
    expect(html).toContain('value="The Band"');
  });
  it("unchanged: submit disabled and described by the hint", () => {
    const html = render();
    expect(submit(html)).toContain('disabled=""');
    expect(submit(html)).toMatch(/aria-describedby="[^"]+"/);
    expect(html).toContain(musicCopy.rename.unchanged);
  });
  it("empty title shows the title hint; a change enables submit without hint", () => {
    const empty = render({ state: { track: t, form: { title: "", artist: "The Band" } } });
    expect(empty).toContain(musicCopy.rename.emptyTitle);
    expect(submit(empty)).toContain('disabled=""');
    const ok = render({ state: { track: t, form: { title: "New", artist: "The Band" } } });
    expect(submit(ok)).not.toContain('disabled=""');
    expect(ok).not.toContain(musicCopy.rename.unchanged);
  });
  it("an error is shown in role=alert and the typed values are kept", () => {
    const html = render({
      state: { track: t, form: { title: "Typed", artist: "" } },
      error: "The service is not available right now.",
    });
    expect(html).toMatch(/role="alert"[^>]*>[^<]*The service is not available/);
    expect(html).toContain('value="Typed"');
  });
});
