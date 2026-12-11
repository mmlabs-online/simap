import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { musicCopy } from "../copy/music";
import { LoungeUploadForm, type LoungeUploadFormProps } from "./LoungeUploadForm";
import { emptyUploadForm, pickFile } from "./music-state";

const copy = musicCopy.lounge;
const noop = () => {};
const picked = (licence: boolean) => ({
  ...pickFile(emptyUploadForm(), new File([new Uint8Array(1)], "Bài ca không quên.mp3"), {
    mp3Only: true,
  }),
  licence,
});
const props = (over: Partial<LoungeUploadFormProps> = {}): LoungeUploadFormProps => ({
  form: picked(true),
  error: null,
  uploading: false,
  cancelled: false,
  quota: null,
  full: false,
  price: null,
  costBlock: null,
  onPick: noop,
  onTitle: noop,
  onArtist: noop,
  onLicence: noop,
  onSubmit: noop,
  onCancel: noop,
  ...over,
});
const render = (over: Partial<LoungeUploadFormProps> = {}) =>
  renderToStaticMarkup(<LoungeUploadForm {...props(over)} />);

describe("LoungeUploadForm", () => {
  it("every field has a visible label; file input accepts .mp3,audio/mpeg only", () => {
    const html = render();
    for (const t of [
      copy.uploadFileLabel,
      musicCopy.upload.titleLabel,
      musicCopy.upload.artistLabel,
      musicCopy.upload.licence,
    ]) {
      expect(html).toContain(`>${t}<`);
    }
    expect(html).toContain('accept=".mp3,audio/mpeg"');
    expect(html).not.toContain("mp4");
  });
  it("submit is aria-disabled and described by the licence hint until ticked", () => {
    const closed = render({ form: picked(false) });
    const hint = closed.match(/aria-describedby="([^"]+-hint)"/)?.[1];
    expect(hint).toBeTruthy();
    expect(closed).toMatch(new RegExp(`id="${hint}"[^>]*>${musicCopy.upload.blocked.licence}<`));
    expect(closed).toMatch(/<button[^>]*type="submit"[^>]*aria-disabled="true"/);
    const open = render();
    expect(open).not.toContain('aria-disabled="true"');
    expect(open).not.toContain("-hint");
  });
  it("the drop zone shows the chosen file name and size, or the choose text with no file", () => {
    const html = render();
    expect(html).toContain("Bài ca không quên.mp3");
    expect(html).toContain(copy.dropChange);
    const empty = render({ form: emptyUploadForm() });
    expect(empty).toContain(copy.dropChoose);
    expect(empty).toContain(musicCopy.upload.noFile);
    const status = empty.match(/aria-describedby="([^"]+-status)"/)?.[1];
    expect(empty).toContain(`id="${status}"`);
  });
  it("shows the quota line when known, none when null", () => {
    const quota = { usedBytes: 12 * 1024 ** 2, limitBytes: 100 * 1024 ** 2 };
    expect(render({ quota })).toContain("Used 12.0 MB of 100 MB");
    expect(render()).not.toContain("Used ");
  });
  it("an error renders in the form's own role=alert and keeps the fields", () => {
    const html = render({ error: "Boom" });
    expect(html).toMatch(/role="alert"[^>]*>Boom</);
    expect(html).toContain("Bài ca không quên");
  });
  it("uploading: fields disabled, progressbar and status named with the file, Cancel upload present, the close note shown", () => {
    const html = render({ uploading: true });
    const name = musicCopy.upload.uploading("Bài ca không quên.mp3");
    expect(html).toContain(`role="progressbar" aria-label="${name}"`);
    expect(html).toMatch(new RegExp(`role="status"[^>]*>${name}<`));
    expect(html).toContain(`>${musicCopy.upload.cancelUpload}<`);
    expect(html).toContain(copy.uploadCloseNote);
    expect(html.match(/disabled=""/g)?.length).toBe(4);
    expect(html).not.toContain('type="submit"');
  });
  it("cancelled shows a role=status note", () => {
    expect(render({ cancelled: true })).toMatch(
      new RegExp(`role="status"[^>]*>${musicCopy.upload.cancelled}<`),
    );
  });
  it("submit reads the priced label with an aria-hidden icon, free at 0, plain when no price", () => {
    const html = render({ price: 2 });
    expect(html).toContain("Upload and queue");
    expect(html).toMatch(/aria-hidden="true"[^>]*\/>[^<]*2 cookies/);
    expect(render({ price: 0 })).toContain("Upload and queue · free");
    expect(render({ price: 0 })).not.toContain("cookie");
    const plain = render();
    expect(plain).toContain(`>${musicCopy.upload.submit}<`);
    expect(plain).not.toContain("cookie");
  });
  it("costBlock disables submit and links the hint; the form's own reason comes first", () => {
    const html = render({ costBlock: "You need 1 more cookie. You have 0 cookies." });
    const hint = html.match(/aria-describedby="([^"]+-hint)"/)?.[1];
    expect(html).toContain(`id="${hint}"`);
    expect(html).toContain("You need 1 more cookie.");
    expect(html).toMatch(
      /type="submit"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*type="submit"/,
    );
    const full = render({ costBlock: "You need 1 more cookie.", full: true });
    expect(full).toContain(copy.uploadBlocked.queueFull);
    expect(full).not.toContain("You need 1 more cookie.");
  });
});
