import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SEASONS } from "@/lib/season";
import { apiErrorMessage } from "../copy/api";
import { themeCopy } from "../copy/theme";
import { initialForm, selectDraft, startSave, type ThemeForm } from "./theme-state";
import { ThemeSettingsView, type ThemeViewState } from "./ThemeSettingsView";

const noop = () => {};
const render = (state: ThemeViewState, access: "ok" | "forbidden" = "ok") =>
  renderToStaticMarkup(
    <ThemeSettingsView
      access={access}
      state={state}
      onRetry={noop}
      onSelect={noop}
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
    const html = ready(initialForm("christmas"));
    expect(html).toContain('<option value="christmas" selected="">Christmas</option>');
    const id = /<select id="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`<label for="${id}"`);
    expect(html).toContain(themeCopy.current("Christmas"));
    expect(html).toContain(themeCopy.hint);
  });
  it("ready with null saved: None selected, Current: None", () => {
    const html = ready(initialForm(null));
    expect(html).toContain(`<option value="" selected="">${themeCopy.none}</option>`);
    expect(html).toContain(themeCopy.current(themeCopy.none));
  });
  it("every SEASONS entry is an option labelled with its registry name, after None", () => {
    const html = ready(initialForm(null));
    const labels = [...html.matchAll(/<option [^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
    expect(labels).toEqual([themeCopy.none, ...SEASONS.map((s) => s.name)]);
  });
  it("Save is disabled when clean, enabled when dirty; saving disables the select", () => {
    expect(ready(initialForm(null))).toMatch(/<button[^>]*disabled=""[^>]*>Save<\/button>/);
    const dirty = selectDraft(initialForm(null), "christmas");
    expect(ready(dirty)).not.toMatch(/<button[^>]*disabled=""/);
    const saving = ready(startSave(dirty)!);
    expect(saving).toContain(themeCopy.saving);
    expect(saving).toContain('aria-busy="true"');
    expect(saving).toMatch(/<select[^>]*disabled=""/);
  });
  it("preview follows the draft; a None draft has no data-season", () => {
    const html = ready(selectDraft(initialForm(null), "christmas"));
    expect(html).toContain('data-theme="light" data-season="christmas"');
    expect(html).toContain('data-theme="dark" data-season="christmas"');
    const none = ready(initialForm(null));
    expect(none).not.toContain("data-season");
    expect(none).toContain(themeCopy.previewNone);
  });
});
