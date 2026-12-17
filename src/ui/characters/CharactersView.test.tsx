import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";
import { groupsCopy } from "../copy/groups";
import { CharactersView, type CharactersViewProps, type ItemsViewProps } from "./CharactersView";
import { defaultSelection } from "./characters-state";
import { colour, options, style } from "./test-options";
import { item, wardrobeItems } from "./test-wardrobe";

const noop = () => {};
const handlers = {
  onSelect: noop,
  onRenameStart: noop,
  onRenameChange: noop,
  onRenameSave: noop,
  onRenameCancel: noop,
  onToggleHidden: noop,
  onMove: noop,
  onAddStart: noop,
  onAddChange: noop,
  onAddSubmit: noop,
  onAddCancel: noop,
  onRetry: noop,
};
const itemHandlers = {
  onPreview: noop,
  onRenameStart: noop,
  onRenameChange: noop,
  onRenameSave: noop,
  onRenameCancel: noop,
  onPriceStart: noop,
  onPriceSave: noop,
  onToggleHidden: noop,
  onMove: noop,
  onUpload: noop,
  onReplace: noop,
  onRetry: noop,
};
const itemsProps = (over: Partial<ItemsViewProps> = {}): ItemsViewProps => ({
  load: { status: "ready", errorCode: null },
  data: wardrobeItems(),
  selectedId: null,
  error: null,
  editing: null,
  handlers: itemHandlers,
  ...over,
});
const base = (over: Partial<CharactersViewProps> = {}): CharactersViewProps => {
  const o = options();
  return {
    access: "ok",
    load: { status: "ready", errorCode: null },
    options: o,
    selection: defaultSelection(o),
    busy: null,
    error: null,
    editing: null,
    adding: null,
    status: null,
    handlers,
    items: itemsProps(),
    ...over,
  };
};
const render = (over: Partial<CharactersViewProps> = {}) =>
  renderToStaticMarkup(<CharactersView {...base(over)} />);
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const off = (b: string) => b.includes(' disabled=""');
const button = (html: string, label: string) =>
  html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? "";

describe("CharactersView", () => {
  it("forbidden: no-access alert, no lists, no add, no preview slot", () => {
    const html = render({ access: "forbidden", options: null, preview: <p>PREVIEW</p> });
    expect(html).toContain(charactersCopy.noAccess);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("<h3");
    expect(html).not.toContain(charactersCopy.items.heading);
    expect(html).not.toContain("Outfit 1");
    expect(html).not.toContain(charactersCopy.add.button);
    expect(html).not.toContain("PREVIEW");
  });

  it("loading: aria-busy; error: role=alert with apiErrorMessage and a Retry button", () => {
    expect(render({ load: { status: "loading", errorCode: null }, options: null })).toContain(
      'aria-busy="true"',
    );
    const html = render({ load: { status: "error", errorCode: "internal" }, options: null });
    expect(html).toContain(apiErrorMessage("internal"));
    expect(html).toContain('role="alert"');
    expect(html).toContain(groupsCopy.retry);
  });

  it("ready: h1, Colours h2 with four h3 lists, Hair styles h2, preview slot", () => {
    const html = render({ preview: <p>PREVIEW</p> });
    expect(html).toContain("<h1");
    expect(html).toContain(charactersCopy.title);
    expect(html).toContain(charactersCopy.colours.heading);
    expect(html).toContain(charactersCopy.hairStyles.heading);
    expect(count(html, /<h2/g)).toBe(3);
    expect(count(html, /<h3/g)).toBe(10);
    for (const k of ["Skin", "Hair", "Shirt", "Pants and shoes"])
      expect(html).toContain(`>${k}</h3>`);
    expect(html).toContain("PREVIEW");
  });

  it("rows: name, hex text, three tone hexes, Hidden pill, counts", () => {
    const skin = [colour("skin", 0), colour("skin", 1, { hidden: true })];
    const o = options({ colours: { ...options().colours, skin } });
    const html = render({ options: o, selection: defaultSelection(o) });
    expect(html).toContain("Skin 1");
    expect(html).toContain(skin[0].hex);
    for (const t of ["light", "mid", "dark"] as const) expect(html).toContain(skin[0].tones[t]);
    expect(html).toContain(`>${charactersCopy.hidden}<`);
    expect(html).toContain(charactersCopy.counts(1, 1));
  });

  it("move buttons: first Up and last Down disabled; accessible names", () => {
    const html = render();
    expect(off(button(html, "Move Skin 1 up"))).toBe(true);
    expect(off(button(html, "Move Skin 3 down"))).toBe(true);
    expect(off(button(html, "Move Skin 2 up"))).toBe(false);
    expect(off(button(html, "Move Skin 2 down"))).toBe(false);
  });

  it("last visible row: Hide stays enabled, hint linked by aria-describedby", () => {
    const skin = [colour("skin", 0), colour("skin", 1, { hidden: true })];
    const o = options({ colours: { ...options().colours, skin } });
    const html = render({ options: o, selection: defaultSelection(o) });
    const hide = button(html, "Hide Skin 1");
    expect(off(hide)).toBe(false);
    const id = /aria-describedby="([^"]+)"/.exec(hide)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain(charactersCopy.row.lastVisibleHint("skin colour"));
  });

  it("row error renders role=alert inside the clicked row; a list error sits under the list", () => {
    const msg = charactersCopy.errors.lastOption("skin colour");
    const rowHtml = render({ error: { list: "skin", rowId: "skin-0", message: msg } });
    const row = rowHtml
      .split('<li class="flex flex-col gap-2')
      .find((li) => li.includes("Skin 1"))!;
    expect(row).toContain(`role="alert"`);
    expect(row).toContain(msg);
    expect(count(rowHtml, /role="alert"/g)).toBe(1);
    const listHtml = render({ error: { list: "hair", rowId: null, message: "LISTERR" } });
    expect(listHtml).toContain("LISTERR");
    expect(listHtml.indexOf("LISTERR")).toBeGreaterThan(listHtml.indexOf("Hair 3"));
  });

  it("Preview button: aria-pressed true on the selected row of each list", () => {
    const html = render();
    expect(count(html, /aria-pressed="true"/g)).toBe(5);
    expect(button(html, "Preview Skin 2")).toContain('aria-pressed="false"');
  });

  it("hair styles have no Add; each colour list has one; at 100 rows Add is disabled with the note", () => {
    expect(count(render(), new RegExp(charactersCopy.add.button, "g"))).toBe(4);
    const many = Array.from({ length: 100 }, (_, i) => colour("shirt", i));
    const o = options({ colours: { ...options().colours, shirt: many } });
    const html = render({ options: o, selection: defaultSelection(o) });
    expect(html).toContain(charactersCopy.add.limitNote);
    expect(count(html, /<button[^>]* disabled=""[^>]*>(?:(?!<\/button>).)*Add colour/g)).toBe(1);
  });

  it("inline rename: the row shows a name input (maxLength 40) with Save, Cancel and its error", () => {
    const html = render({
      editing: { list: "skin", id: "skin-0", draft: "Skin 1", error: "NAMEERR" },
    });
    expect(html).toContain('maxLength="40"');
    expect(html).toContain('value="Skin 1"');
    expect(html).toContain(">Save<");
    expect(html).toContain("NAMEERR");
  });

  it("busy: every mutating button is disabled", () => {
    const html = render({ busy: "skin-0" });
    const mutating = [
      ...html.matchAll(/<button[^>]*aria-label="(?:Rename|Hide|Show|Move) [^"]*"[^>]*>/g),
    ].map((m) => m[0]);
    expect(mutating.length).toBeGreaterThan(20);
    for (const b of mutating) expect(off(b)).toBe(true);
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>(?:(?!<\/button>).)*Add colour/);
  });

  it("clean UI kit: no pixel classes", () => {
    const html = render({
      options: options({ hairStyles: [style(1)] }),
    });
    expect(html).not.toMatch(/class="[^"]*(pixel|px-outline)/);
    expect(html).toContain("rounded-xl");
    expect(html).toContain('data-variant="tonal"');
  });

  describe("items", () => {
    const itemRow = (html: string, name: string) =>
      html.split('<li class="flex flex-col gap-2').find((li) => li.includes(`>${name}<`)) ?? "";

    it("h2 Items after Hair styles; four h3 lists in order; an empty slot shows its note", () => {
      const html = render();
      expect(html.indexOf(`>${charactersCopy.items.heading}</h2>`)).toBeGreaterThan(
        html.indexOf(`>${charactersCopy.hairStyles.heading}</h2>`),
      );
      const names = Object.values(charactersCopy.items.slots);
      const at = names.map((n) => html.indexOf(`>${n}</h3>`));
      expect(at.every((i) => i > 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(count(html, new RegExp(charactersCopy.items.empty, "g"))).toBe(2);
    });

    it("loading: aria-busy inside the section only; error: alert with Retry, colours still render", () => {
      const loading = render({
        items: itemsProps({ load: { status: "loading", errorCode: null }, data: null }),
      });
      expect(loading).toContain(`aria-label="${charactersCopy.items.loading}"`);
      expect(loading).toContain(">Skin</h3>");
      expect(loading).not.toContain(">Outfits</h3>");
      const err = render({
        items: itemsProps({ load: { status: "error", errorCode: "internal" }, data: null }),
      });
      expect(err).toContain(apiErrorMessage("internal"));
      expect(err).toContain(groupsCopy.retry);
      expect(err).toContain(">Skin</h3>");
    });

    it("rows: name, Hidden and Recolourable pills, counts", () => {
      const html = render({
        items: itemsProps({
          data: wardrobeItems({ face: [item("face", 0), item("face", 1, { hidden: true })] }),
        }),
      });
      expect(itemRow(html, "Outfit 1")).toContain(`>${charactersCopy.items.recolourable}<`);
      expect(itemRow(html, "Glasses 1")).not.toContain(`>${charactersCopy.items.recolourable}<`);
      expect(itemRow(html, "Glasses 2")).toContain(`>${charactersCopy.hidden}<`);
      expect(html).toContain(charactersCopy.counts(1, 1));
    });

    it("a priced row shows '250 cookies' and a free row 'Free' as text", () => {
      const html = render({
        items: itemsProps({
          data: wardrobeItems({ face: [item("face", 0, { price: 250 }), item("face", 1)] }),
        }),
      });
      expect(itemRow(html, "Glasses 1")).toContain(">250 cookies<");
      expect(itemRow(html, "Glasses 2")).toContain(`>${charactersCopy.items.free}<`);
    });

    it("Price button is labelled and disabled while a write is in flight", () => {
      expect(off(button(render(), "Set the price of Glasses 1"))).toBe(false);
      const busy = render({ items: itemsProps(), busy: "face-1" });
      expect(off(button(busy, "Set the price of Glasses 1"))).toBe(true);
    });

    it("price editor: labelled field, hint linked, error alert, Save and Cancel; no rename field", () => {
      const html = render({
        items: itemsProps({
          editing: { slot: "face", id: "face-0", field: "price", draft: "250", error: "PRICEERR" },
        }),
      });
      expect(html).toContain(charactersCopy.row.priceField);
      expect(html).toContain(charactersCopy.row.priceHint);
      expect(html).toContain('inputMode="numeric"');
      expect(html).toMatch(/aria-describedby="[^"]*-hint [^"]*-edit"/);
      expect(html).toMatch(/role="alert"[^>]*>PRICEERR</);
      expect(html).toContain(`>${charactersCopy.row.save}<`);
      expect(html).not.toContain(`>${charactersCopy.row.renameField}<`);
    });

    it("move buttons: first Up and last Down disabled; no last-visible hint", () => {
      const html = render({
        items: itemsProps({ data: wardrobeItems({ face: [item("face", 0)] }) }),
      });
      expect(off(button(html, "Move Outfit 1 up"))).toBe(true);
      expect(off(button(html, "Move Outfit 2 down"))).toBe(true);
      expect(off(button(html, "Move Outfit 1 down"))).toBe(false);
      expect(off(button(html, "Move Outfit 2 up"))).toBe(false);
      expect(off(button(html, "Hide Glasses 1"))).toBe(false);
      expect(html).not.toContain("Last visible glasses");
    });

    it("Preview: aria-pressed true only on the picked item; disabled with a note when not previewable", () => {
      const html = render({ items: itemsProps({ selectedId: "outfit-1" }) });
      expect(button(html, "Preview Outfit 2")).toContain('aria-pressed="true"');
      expect(button(html, "Preview Outfit 1")).toContain('aria-pressed="false"');
      expect(count(html, /aria-pressed="true"/g)).toBe(6);
      const up = render({
        items: itemsProps({
          data: wardrobeItems({
            headwear: [item("headwear", 0, { builtinKey: null, hairMode: null })],
          }),
        }),
      });
      expect(off(button(up, "Preview Cap 1"))).toBe(true);
      expect(up).toContain(charactersCopy.items.noPreview);
    });

    it("inline rename: name input (maxLength 40) with Save, Cancel and its error", () => {
      const html = render({
        items: itemsProps({
          editing: { slot: "face", id: "face-0", draft: "Glasses 1", error: "NAMEERR" },
        }),
      });
      expect(html).toContain('value="Glasses 1"');
      expect(html).toContain("NAMEERR");
      expect(html).toContain(">Cancel<");
    });

    it("row error renders inside the clicked row; a slot error sits under the list", () => {
      const rowHtml = render({
        items: itemsProps({ error: { slot: "outfit", rowId: "outfit-0", message: "ROWERR" } }),
      });
      expect(itemRow(rowHtml, "Outfit 1")).toContain("ROWERR");
      expect(count(rowHtml, /role="alert"/g)).toBe(1);
      const listHtml = render({
        items: itemsProps({ error: { slot: "face", rowId: null, message: "SLOTERR" } }),
      });
      expect(listHtml.indexOf("SLOTERR")).toBeGreaterThan(listHtml.indexOf("Glasses 2"));
    });

    it("busy: every mutating item button is disabled", () => {
      const html = render({ busy: "outfit-0" });
      const mutating = [
        ...html.matchAll(
          /<button[^>]*aria-label="(?:Rename|Hide|Show|Move) (?:Outfit|Cap|Glasses)[^"]*"[^>]*>/g,
        ),
      ].map((m) => m[0]);
      expect(mutating.length).toBe(24);
      for (const b of mutating) expect(off(b)).toBe(true);
    });

    it("each slot header has Upload item; disabled at 100 rows with the cap note; disabled while busy", () => {
      const html = render();
      const uploads = [...html.matchAll(/<button[^>]*aria-label="Upload an item to [^"]*"[^>]*>/g)];
      expect(uploads.length).toBe(5);
      for (const u of uploads) expect(off(u[0])).toBe(false);
      expect(html).not.toContain(charactersCopy.upload.capNote(100));
      const full = Array.from({ length: 100 }, (_, i) => item("top", i));
      const capped = render({ items: itemsProps({ data: wardrobeItems({ top: full }) }) });
      expect(off(button(capped, "Upload an item to top"))).toBe(true);
      expect(capped).toContain(charactersCopy.upload.capNote(100));
      expect(off(button(render({ busy: "x" }), "Upload an item to face"))).toBe(true);
    });

    it("Pet group lists pets with Price, Rename, Hide, Move, the price pill and an Upload button", () => {
      const pets = [item("pet", 0, { price: 500 }), item("pet", 1, { price: 500 })];
      const html = render({ items: itemsProps({ data: wardrobeItems({ pet: pets }) }) });
      expect(html).toContain(">Pets</h3>");
      expect(itemRow(html, "Pet 1")).toContain(">500 cookies<");
      expect(off(button(html, "Set the price of Pet 1"))).toBe(false);
      expect(off(button(html, "Rename Pet 1"))).toBe(false);
      expect(off(button(html, "Hide Pet 1"))).toBe(false);
      expect(off(button(html, "Move Pet 1 down"))).toBe(false);
      expect(html).toContain("Upload an item to pet");
      expect(html).toContain("Upload an item to face");
    });

    it("an uploaded pet row has Replace sheet; a starter pet does not", () => {
      const data = wardrobeItems({
        pet: [item("pet", 0), item("pet", 1, { builtinKey: null, imageVersion: 1 })],
      });
      const html = render({ items: itemsProps({ data }) });
      expect(count(html, /aria-label="Replace the sheet of /g)).toBe(1);
      expect(button(html, "Replace the sheet of Pet 2")).not.toBe("");
    });

    it("Replace sheet shows on uploaded rows only and is disabled while busy", () => {
      const data = wardrobeItems({
        face: [item("face", 0), item("face", 1, { builtinKey: null })],
      });
      const html = render({ items: itemsProps({ data }) });
      expect(count(html, /aria-label="Replace the sheet of /g)).toBe(1);
      expect(button(html, "Replace the sheet of Glasses 2")).not.toBe("");
      expect(off(button(html, "Replace the sheet of Glasses 2"))).toBe(false);
      const busy = render({ busy: "x", items: itemsProps({ data }) });
      expect(off(button(busy, "Replace the sheet of Glasses 2"))).toBe(true);
    });
  });
});
