import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { musicCopy } from "../copy/music";
import { emptyUploadForm, pickFile, type UploadForm } from "./music-state";
import { UploadDialog, type UploadDialogProps } from "./UploadDialog";

const noop = () => {};
const render = (form: UploadForm | null, over: Partial<UploadDialogProps> = {}) =>
  renderToStaticMarkup(
    <UploadDialog
      form={form}
      error={null}
      uploading={false}
      cancelled={false}
      usedBytes={0}
      limitBytes={1024 ** 3}
      onClose={noop}
      onSubmit={noop}
      onPick={noop}
      onTitle={noop}
      onArtist={noop}
      onLicence={noop}
      {...over}
    />,
  );
const picked = (licence = false): UploadForm => ({
  ...pickFile(emptyUploadForm(), new File([new Uint8Array(4)], "Song.mp3")),
  licence,
});
const submit = (html: string) => html.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? "";
const copy = musicCopy.upload;

describe("UploadDialog", () => {
  it("closed renders nothing", () => {
    expect(render(null)).toBe("");
  });
  it("licence unticked: submit disabled and described by the blocked hint", () => {
    const html = render(picked(false));
    const btn = submit(html);
    expect(btn).toContain('disabled=""');
    const id = btn.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain(copy.blocked.licence);
  });
  it("everything set: submit enabled", () => {
    const btn = submit(render(picked(true)));
    expect(btn).not.toContain('disabled=""');
  });
  it("file input accepts the audio types; fields have labels", () => {
    const html = render(picked());
    expect(html).toContain('accept=".mp3,.mp4,.m4a,audio/mpeg,audio/mp4"');
    for (const label of [copy.fileLabel, copy.titleLabel, copy.artistLabel, copy.licence]) {
      expect(html).toContain(`>${label}</span>`);
    }
    expect(html).toContain('maxLength="100"');
  });
  it("uploading: indeterminate progressbar, status, Cancel upload, fields disabled", () => {
    const html = render(picked(true), { uploading: true });
    const bar = html.match(/<div[^>]*role="progressbar"[^>]*>/)?.[0] ?? "";
    expect(bar).toBeTruthy();
    expect(bar).not.toContain("aria-valuenow");
    expect(html).toContain(copy.uploading("Song.mp3"));
    expect(html).toContain(copy.cancelUpload);
    expect(html).toContain(copy.submitting);
    expect(html.match(/<input[^>]*type="file"[^>]*>/)?.[0]).toContain('disabled=""');
  });
  it("error is shown in a role=alert and the values are kept", () => {
    const html = render(picked(true), { error: "The track is too long." });
    expect(html).toMatch(/role="alert"[^>]*>The track is too long\./);
    expect(html).toContain('value="Song"');
  });
  it("cancelled note", () => {
    expect(render(picked(true), { cancelled: true })).toContain(copy.cancelled);
  });
});
