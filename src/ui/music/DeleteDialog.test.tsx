import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MusicLibraryTrackDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { DeleteDialog } from "./DeleteDialog";

const track: MusicLibraryTrackDto = {
  id: "t1",
  title: "Sóng gió",
  artist: null,
  format: "mp3",
  durationMs: 1000,
  sizeBytes: 1,
  uploadedBy: "s",
  uploadedAt: "2026-03-05T17:30:00Z",
  hidden: false,
  uploadedByName: "Nguyễn Văn Ánh",
  uploadedByDeactivated: false,
  source: "admin",
};
const noop = () => {};
const render = (over: Partial<Parameters<typeof DeleteDialog>[0]> = {}) =>
  renderToStaticMarkup(
    <DeleteDialog
      track={track}
      error={null}
      deleting={false}
      onClose={noop}
      onSubmit={noop}
      {...over}
    />,
  );

describe("DeleteDialog", () => {
  it("renders nothing without a track", () => {
    expect(render({ track: null })).toBe("");
  });
  it("names the track and says it is permanent and cannot be undone", () => {
    const html = render();
    expect(html).toContain(musicCopy.delete.title);
    expect(html).toContain("Delete Sóng gió? This is permanent and cannot be undone.");
    expect(html).toContain(musicCopy.delete.submit);
    expect(html).toContain("Cancel");
  });
  it("while running: shows Deleting and disables the buttons; an error is shown", () => {
    const html = render({ deleting: true });
    expect(html).toContain(musicCopy.delete.submitting);
    expect(html).toContain('disabled=""');
    expect(render({ error: "Only an Admin can change the music library." })).toContain(
      "Only an Admin can change the music library.",
    );
  });
});
