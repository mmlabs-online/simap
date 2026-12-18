import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SEASONS, type SeasonState } from "@/lib/season";
import { apiErrorMessage } from "../copy/api";
import { effectCopy, themeCopy } from "../copy/theme";
import { initialForm, selectDraft, startSave, toggleEffect, type ThemeForm } from "./theme-state";
import { ThemeSettingsView, type ThemeViewState } from "./ThemeSettingsView";

const noop = () => {};
const NONE: SeasonState = { season: null, effects: [] };
const CH_ALL: SeasonState = { season: "christmas", effects: ["snowfall", "season-cursor"] };
const render = (state: ThemeViewState, access: "ok" | "forbidden" = "ok") =>
  renderToStaticMarkup(
    <ThemeSettingsView
      access={access}
      state={state}
      onRetry={noop}
      onSelect={noop}
      onToggleEffect={noop}
      onSave={noop}
    />,
  );
const ready = (form: ThemeForm) => render({ status: "ready", form });

describe("ThemeSettingsView", () => {
  it("forbidden: title, no-access alert, no select, no button", () => {
    const html = render({ status: "loading" }, "forbidden");
    expect(html).toContain(`>${themeCopy.title}</h1>`);
    expect(html).toContain(`role="alert"`);
    expect(html).toContain(themeCopy.noAccess);
    expect(html).not.toContain("<select");
    expect(html).not.toContain("<button");
    expect(html).not.toContain('role="switch"');
  });
  it("loading: aria-busy, no select", () => {
    const html = render({ status: "loading" });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("<select");
  });
  it("load error: alert with the message and a Retry button", () => {
    const html = render({ status: "error", errorCode: "unavailable" });
    expect(html).toContain(apiErrorMessage("unavailable"));
    expect(html).toContain(themeCopy.retry);
  });
  it("ready with christmas saved: option selected, label for the select, current line, hint", () => {
    const html = ready(initialForm(CH_ALL));
    expect(html).toContain('<option value="christmas" selected="">Christmas</option>');
    const id = /<select id="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`<label for="${id}"`);
    expect(html).toContain(themeCopy.current("Christmas"));
    expect(html).toContain(themeCopy.hint);
  });
  it("ready with null saved: None selected, Current: None", () => {
    const html = ready(initialForm(NONE));
    expect(html).toContain(`<option value="" selected="">${themeCopy.none}</option>`);
    expect(html).toContain(themeCopy.current(themeCopy.none));
  });
  it("every SEASONS entry is an option labelled with its registry name, after None", () => {
    const html = ready(initialForm(NONE));
    const labels = [...html.matchAll(/<option [^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
    expect(labels).toEqual([themeCopy.none, ...SEASONS.map((s) => s.name)]);
  });
  it("Save is disabled when clean, enabled when dirty; saving disables the select", () => {
    expect(ready(initialForm(NONE))).toMatch(/<button[^>]*disabled=""[^>]*>Save<\/button>/);
    const dirty = selectDraft(initialForm(NONE), "christmas");
    expect(ready(dirty)).not.toMatch(/<button[^>]*disabled=""/);
    const saving = ready(startSave(dirty)!);
    expect(saving).toContain(themeCopy.saving);
    expect(saving).toContain('aria-busy="true"');
    expect(saving).toMatch(/<select[^>]*disabled=""/);
  });
  it("preview follows the draft; a None draft has no data-season", () => {
    const html = ready(selectDraft(initialForm(NONE), "christmas"));
    expect(html).toContain('data-theme="light" data-season="christmas"');
    expect(html).toContain('data-theme="dark" data-season="christmas"');
    const none = ready(initialForm(NONE));
    expect(none).not.toContain("data-season");
    expect(none).toContain(themeCopy.previewNone);
  });
  it("christmas draft: fieldset with legend Effects and two role=switch inputs, labelled, checked per draft", () => {
    const html = ready(initialForm({ season: "christmas", effects: ["season-cursor"] }));
    expect(html).toMatch(/<fieldset[^>]*><legend[^>]*>Effects<\/legend>/);
    const inputs = html.match(/<input[^>]*role="switch"[^>]*>/g)!;
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).not.toContain('checked=""');
    expect(inputs[1]).toContain('checked=""');
    expect(inputs[0]).toContain("aria-describedby=");
    expect(html).toContain(effectCopy("christmas", "snowfall").label);
    expect(html).toContain(effectCopy("christmas", "season-cursor").hint);
    expect(html).toContain(themeCopy.effectsHint);
    expect(html).toContain("Snowfall");
    expect(html).not.toContain("Falling blossoms");
  });
  it("tet draft: two switches, both checked; option selected; preview has data-season tet light and dark", () => {
    const html = ready(selectDraft(initialForm(NONE), "tet"));
    const inputs = html.match(/<input[^>]*role="switch"[^>]*>/g)!;
    expect(inputs).toHaveLength(2);
    for (const i of inputs) expect(i).toContain('checked=""');
    expect(html).toContain('<option value="tet" selected="">Tết (Lunar New Year)</option>');
    expect(html).toContain('data-theme="light" data-season="tet"');
    expect(html).toContain('data-theme="dark" data-season="tet"');
  });
  it("tet draft: Falling blossoms and the Tết hints; no Snowfall", () => {
    const html = ready(selectDraft(initialForm(NONE), "tet"));
    expect(html).toContain("Falling blossoms");
    expect(html).toContain(effectCopy("tet", "snowfall").hint);
    expect(html).toContain("red and gold Lunar New Year one");
    expect(html).not.toContain("Snowfall");
  });
  it("None draft: no fieldset, no role=switch", () => {
    const html = ready(initialForm(NONE));
    expect(html).not.toContain("<fieldset");
    expect(html).not.toContain('role="switch"');
  });
  it("saving disables the switches; effect-only change enables Save", () => {
    const f = toggleEffect(initialForm(CH_ALL), "snowfall", false);
    expect(ready(f)).not.toMatch(/<button[^>]*disabled=""/);
    expect(ready(initialForm(CH_ALL))).toMatch(/<button[^>]*disabled=""[^>]*>Save<\/button>/);
    const saving = ready(startSave(f)!);
    for (const i of saving.match(/<input[^>]*role="switch"[^>]*>/g)!)
      expect(i).toContain('disabled=""');
  });
});
