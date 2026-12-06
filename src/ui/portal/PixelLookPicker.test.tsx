import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { portalCopy } from "../copy/portal";
import { PixelLookPicker, type PixelLookPickerProps } from "./PixelLookPicker";
import {
  canReset,
  choose,
  isDerived,
  offered,
  pickerLook,
  pickerLookWith,
  type PickerState,
} from "./pixel-look-state";
import { item, lookDtos, readyPicker, realAtlas, refs, U } from "./test-look";

const copy = portalCopy.profile.character;

const propsOf = (s: PickerState, p: Partial<PixelLookPickerProps> = {}): PixelLookPickerProps => ({
  groups: s.dtos ? offered(s.dtos, s.saved) : null,
  draft: s.draft,
  character: pickerLook(s),
  lookWith: (key, id) => pickerLookWith(s, key, id),
  isDerived: isDerived(s),
  optionsStatus: s.optionsStatus,
  lookFailed: s.lookStatus === "failed",
  locked: false,
  canReset: canReset(s),
  atlas: null,
  atlasFailed: false,
  onChoose: () => {},
  onReset: () => {},
  onRetry: () => {},
  ...p,
});
const render = (s: PickerState = readyPicker(refs()), p: Partial<PixelLookPickerProps> = {}) =>
  renderToStaticMarkup(<PixelLookPicker {...propsOf(s, p)} />);
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const fieldset = (html: string, key: string) =>
  html.match(new RegExp(`<fieldset(?:(?!</fieldset>).)*pixel-look-${key}.*?</fieldset>`, "s"))![0];

describe("PixelLookPicker", () => {
  it("renders 8 fieldsets with legends in order; swatches named by the org's names (aria-label), not 'Option n of m'", () => {
    const html = render();
    expect(count(html, /<fieldset/g)).toBe(8);
    const legends = [...html.matchAll(/<legend[^>]*>([^<]*)<\/legend>/g)].map((m) => m[1]);
    expect(legends).toEqual(Object.values(copy.layers));
    expect(html).toContain('aria-label="Skin 2"');
    expect(html).not.toMatch(/ of \d/);
    expect(count(fieldset(html, "skin"), /type="radio"/g)).toBe(3);
    expect(count(fieldset(html, "style"), /type="radio"/g)).toBe(3);
  });

  it("hidden rows not worn are not rendered; the worn hidden one is, with its caption, and is checked", () => {
    const dtos = lookDtos();
    dtos.options.colours.skin[0].hidden = true;
    dtos.options.colours.skin[1].hidden = true;
    const html = render(readyPicker(refs(), dtos));
    const skin = fieldset(html, "skin");
    expect(skin).not.toContain('aria-label="Skin 1"');
    expect(skin).toContain(`aria-label="Skin 2, ${copy.notOffered}"`);
    expect(skin).toContain(copy.notOffered);
    expect(count(skin, /type="radio"/g)).toBe(2);
    expect(skin.match(/<input[^>]*aria-label="Skin 2[^>]*>/)![0]).toContain('checked=""');
  });

  it('item groups have "None" (checked when the slot is empty); an empty group shows only "None" and "No items offered yet"; outfit items carry the "Outfit" tag', () => {
    const dtos = lookDtos();
    dtos.items.items.face = [];
    const html = render(readyPicker(refs(), dtos));
    const face = fieldset(html, "face");
    expect(count(face, /type="radio"/g)).toBe(1);
    expect(face).toContain(copy.none);
    expect(face).toContain(copy.noItems);
    expect(face).toContain('checked=""');
    const top = fieldset(html, "top");
    expect(count(top, /type="radio"/g)).toBe(1 + 3);
    expect(count(top, new RegExp(copy.outfitTag, "g"))).toBe(2);
    const s = choose(readyPicker(refs(), dtos), "headwear", U("item-peaked-cap"));
    const head = fieldset(render(s), "headwear");
    expect(head.match(/<input[^>]*value=""[^>]*>/)![0]).not.toContain('checked=""');
  });

  it("options loading: aria-busy and no group is clickable; locked disables radios and Reset", () => {
    const loading = render({ ...readyPicker(), optionsStatus: "loading", dtos: null, draft: null });
    expect(loading).toContain('aria-busy="true"');
    expect(count(loading, /type="radio"/g)).toBe(0);
    const html = render(readyPicker(refs()), { locked: true });
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g)!;
    expect(radios.length).toBeGreaterThan(0);
    for (const r of radios) expect(r).toContain('disabled=""');
    expect(html.match(/<button[^>]*>/g)!.at(-1)).toContain('disabled=""');
  });

  it("options failed: the message and a Retry button, no option groups", () => {
    const html = render({ ...readyPicker(), optionsStatus: "failed", dtos: null, draft: null });
    expect(html).toContain(copy.optionsFailed);
    expect(html).toContain(copy.retry);
    expect(count(html, /<fieldset/g)).toBe(0);
  });

  it("the selected option carries the check icon (not colour alone); radios share a name per group", () => {
    const html = render();
    expect(count(fieldset(html, "skin"), />check<\/span>/g)).toBe(1);
    expect(count(fieldset(html, "style"), />check<\/span>/g)).toBe(1);
    expect(count(fieldset(html, "face"), />check<\/span>/g)).toBe(1);
    for (const key of ["skin", "hair", "style", "shirt", "pants", "top", "headwear", "face"]) {
      const names = new Set(fieldset(html, key).match(/name="[^"]*"/g));
      expect(names).toEqual(new Set([`name="pixel-look-${key}"`]));
    }
  });

  it("swatch and card labels carry the kit 44 px classes and the focus ring", () => {
    const labels = render().match(/<label[^>]*>/g)!;
    for (const l of labels) {
      expect(l).toContain("min-h-control");
      expect(l).toContain("min-w-control");
      expect(l).toContain("has-[:focus-visible]:outline-focus");
      expect(l).not.toContain("opacity-");
    }
  });

  it("isDerived shows the automatic line; the load failure line shows only when the look failed; the stage and the grid render with an atlas", () => {
    expect(render(readyPicker(null), { isDerived: true })).toContain(copy.automatic);
    expect(render()).not.toContain(copy.automatic);
    expect(render()).not.toContain(copy.loadFailed);
    expect(render(readyPicker(refs()), { lookFailed: true })).toContain(copy.loadFailed);
    const html = render(readyPicker(refs()), { atlas: realAtlas });
    expect(html).toContain(`aria-label="${copy.gridLabel}"`);
    expect(html).toContain('aria-labelledby="pixel-look-heading"');
  });

  it("Reset character is disabled when !canReset or locked", () => {
    const reset = (p: Partial<PixelLookPickerProps>) =>
      render(readyPicker(refs()), p)
        .match(/<button[^>]*>/g)!
        .at(-1)!;
    expect(reset({ canReset: true })).not.toContain('disabled=""');
    expect(reset({ canReset: false })).toContain('disabled=""');
    expect(reset({ locked: true })).toContain('disabled=""');
  });

  it("an item without art is not offered (uploads)", () => {
    const dtos = lookDtos();
    dtos.items.items.face.push(item("face", null, { imageVersion: null }));
    const html = render(readyPicker(refs(), dtos));
    expect(count(fieldset(html, "face"), /type="radio"/g)).toBe(2);
  });
});
