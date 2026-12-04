import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";
import { groupsCopy } from "../copy/groups";
import { CharactersView, type CharactersViewProps } from "./CharactersView";
import { defaultSelection } from "./characters-state";
import { colour, options, style } from "./test-options";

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
    expect(count(html, /<h2/g)).toBe(2);
    expect(count(html, /<h3/g)).toBe(5);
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
});
