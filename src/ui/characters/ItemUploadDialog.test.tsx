import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { charactersCopy } from "../copy/characters";
import { ItemUploadDialog, type ItemUploadDialogProps } from "./ItemUploadDialog";
import { item } from "./test-wardrobe";
import { createForm, replaceForm, type SheetPixels, type UploadForm } from "./wardrobe-upload";

const noop = () => {};
const render = (form: UploadForm | null, over: Partial<ItemUploadDialogProps> = {}) =>
  renderToStaticMarkup(
    <ItemUploadDialog
      form={form}
      error={null}
      submitting={false}
      busy={false}
      onClose={noop}
      onSubmit={noop}
      onPick={noop}
      onChange={noop}
      {...over}
    />,
  );
const readyFile = (pixels: SheetPixels | null = null): UploadForm["file"] => ({
  kind: "ready",
  name: "a.png",
  bytes: new Uint8Array(1),
  pixels,
  url: "blob:sheet",
});
const submit = (html: string) => html.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? "";
const copy = charactersCopy.upload;

describe("ItemUploadDialog", () => {
  it("closed: renders nothing", () => {
    expect(render(null)).toBe("");
  });

  it("create mode: slot in the title, template link with download, size hint", () => {
    const html = render(createForm("top"));
    expect(html).toContain(copy.titleCreate("top"));
    expect(html).toMatch(/<a[^>]*href="\/wardrobe-templates\/top\.png"[^>]*download/);
    expect(html).toContain("160 × 336");
    expect(html.match(/<a[^>]*download[^>]*>/)?.[0]).toContain("text-text-primary");
    expect(html).not.toContain("text-workspace-action");
  });

  it("the file input is an image/png file input inside a label with visible text", () => {
    const html = render(createForm("top"));
    expect(html).toMatch(
      /<label[^>]*>\s*<span[^>]*>Sheet \(PNG\)<\/span><input[^>]*type="file"[^>]*accept="image\/png"/,
    );
  });

  it("Upload is disabled until the licence is ticked; the hint id is the submit's aria-describedby", () => {
    const base = { ...createForm("face"), name: "Glasses", file: readyFile() };
    const off = render(base);
    expect(submit(off)).toContain('disabled=""');
    const hint = submit(off).match(/aria-describedby="([^"]+)"/)?.[1];
    expect(hint).toBeTruthy();
    expect(off).toContain(`id="${hint}"`);
    expect(off).toContain(copy.blocked.licence);
    const on = render({ ...base, licence: true });
    expect(submit(on)).not.toContain('disabled=""');
  });

  it("while submitting, the submit button has no aria-describedby (the hint is hidden)", () => {
    const base = { ...createForm("face"), name: "Glasses", file: readyFile() };
    const html = render(base, { submitting: true });
    expect(submit(html)).not.toContain("aria-describedby");
    expect(html).not.toContain(copy.blocked.licence);
  });

  it("an invalid file shows role=alert referenced by the input, and Upload stays disabled", () => {
    const form = {
      ...createForm("top"),
      name: "x",
      licence: true,
      file: {
        kind: "refused" as const,
        name: "a.png",
        code: "image_bad_size",
        px: { width: 1, height: 2 },
      },
    };
    const html = render(form);
    const alertId = html.match(/<p id="([^"]+)" role="alert"/)?.[1];
    expect(alertId).toBeTruthy();
    expect(html).toContain("yours is 1 × 2");
    const input = html.match(/<input[^>]*type="file"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('aria-invalid="true"');
    expect(input).toContain(`aria-describedby="${alertId}"`);
    expect(submit(html)).toContain('disabled=""');
  });

  it("checking state: aria-busy and the file name", () => {
    const html = render({ ...createForm("top"), file: { kind: "checking", name: "sheet.png" } });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Checking sheet.png");
  });

  it("a ready file shows the sheet at 1x and 2x, pixelated, with alt text and the unchecked note", () => {
    const html = render({ ...createForm("top"), file: readyFile() });
    const imgs = [...html.matchAll(/<img[^>]*>/g)].map((m) => m[0]);
    expect(imgs).toHaveLength(2);
    expect(imgs[0]).toContain('src="blob:sheet"');
    expect(imgs[0]).toContain('width="160"');
    expect(imgs[1]).toContain('width="320"');
    expect(imgs[1]).toContain("image-rendering:pixelated");
    expect(imgs[0]).toContain(`alt="${copy.previewAlt(1)}"`);
    expect(html).toContain(copy.unchecked);
  });

  it("recolourable shows for top and outfit only; hair mode for headwear only", () => {
    expect(render(createForm("top"))).toContain("Recolourable:");
    expect(render(createForm("outfit"))).toContain("Recolourable:");
    expect(render(createForm("face"))).not.toContain("Recolourable:");
    expect(render(createForm("top"))).not.toContain(copy.hairMode.label);
    const cap = render(createForm("headwear"));
    expect(cap).toContain(copy.hairMode.label);
    for (const t of [copy.hairMode.full, copy.hairMode.trim, copy.hairMode.hidden]) {
      expect(cap).toContain(t.replace(/\(/, "(").replace(/&/g, "&amp;"));
    }
    expect(cap).not.toContain("Recolourable:");
  });

  it("replace mode hides name, recolourable and hair mode, shows the keeps note and the submit label", () => {
    const html = render(replaceForm(item("top", 2, { builtinKey: null, name: "Red top" })));
    expect(html).toContain(copy.titleReplace("Red top"));
    expect(html).toContain(copy.keepsNote);
    expect(html).not.toContain(`>${copy.nameLabel}<`);
    expect(html).not.toContain("Recolourable:");
    expect(submit(html)).toBeTruthy();
    expect(html).toContain(`>${copy.submitReplace}</button>`);
  });

  it("submitting: the label is Uploading… and the fields are disabled", () => {
    const html = render(
      { ...createForm("face"), licence: true, file: readyFile() },
      { submitting: true },
    );
    expect(html).toContain(copy.submitting);
    expect(html.match(/<input[^>]*type="file"[^>]*>/)?.[0]).toContain('disabled=""');
    expect(html.match(/<input[^>]*type="checkbox"[^>]*>/)?.[0]).toContain('disabled=""');
  });

  it("a ready file shows the worn grid; an unchecked file shows the note; headwear without hair mode shows the hint", () => {
    const form = { ...createForm("headwear"), file: readyFile() };
    const worn = {
      state: "loading",
      atlas: null,
      grid: null,
      pet: null,
      hairDefaulted: true,
    } as const;
    const html = render(form, { worn });
    expect(html).toContain(copy.worn.heading);
    expect(html).toContain(copy.worn.loading);
    expect(html).toContain(copy.worn.hairHint);
    const unchecked = render(form, { worn: { ...worn, state: "unchecked", hairDefaulted: false } });
    expect(unchecked).toContain(copy.worn.unchecked);
    expect(unchecked).not.toContain(copy.worn.hairHint);
    expect(render(createForm("top"), { worn })).not.toContain(copy.worn.heading);
    expect(render(form)).not.toContain(copy.worn.heading);
  });

  it("pet: template link /wardrobe-templates/pet.png, pet hint, no recolourable or hair mode controls", () => {
    const html = render(createForm("pet"));
    expect(html).toContain(copy.titleCreate("pet"));
    expect(html).toMatch(/<a[^>]*href="\/wardrobe-templates\/pet\.png"[^>]*download/);
    expect(html).toContain("Draw the pet in all 16 cells");
    expect(html).toContain("128 × 128");
    expect(html).not.toContain(copy.recolourable);
    expect(html).not.toContain(copy.hairMode.label);
    const replace = render(replaceForm(item("pet", 0, { builtinKey: null, imageVersion: 1 })));
    expect(replace).toContain(copy.keepsNotePet);
  });

  it("pet: shows the pet frame grid, not the sample character grid", () => {
    const form = { ...createForm("pet"), file: readyFile() };
    const cells = Array.from({ length: 18 }, (_, i) => ({
      dir: "s" as const,
      pose: String(i),
      box: null,
    }));
    const worn = {
      state: "ready",
      atlas: null,
      grid: null,
      pet: { width: 16, height: 16, cells },
      hairDefaulted: false,
    } as const;
    const html = render(form, { worn });
    expect(html).toContain(copy.pet.heading);
    expect(html).toContain(copy.pet.caption(1));
    expect(html).toContain(copy.pet.poses.sleep);
    expect(html).not.toContain(copy.worn.heading);
    expect(html).not.toContain(copy.worn.poses.stand);
  });
});
