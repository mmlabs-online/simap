import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import type { SeasonState } from "@/lib/season";
import { apiErrorMessage } from "../copy/api";
import { themeCopy } from "../copy/theme";
import { createThemeApi } from "./theme-api";
import {
  initialForm,
  runSave,
  selectDraft,
  startSave,
  toggleEffect,
  type ThemeForm,
} from "./theme-state";
import { ThemeSettingsView } from "./ThemeSettingsView";

const noop = () => {};
const NONE: SeasonState = { season: null, effects: [] };
const CH_ALL: SeasonState = { season: "christmas", effects: ["snowfall", "season-cursor"] };
const CH_COLD: SeasonState = { season: "christmas", effects: ["season-cursor"] };
const markup = (form: ThemeForm) =>
  renderToStaticMarkup(
    <ThemeSettingsView
      access="ok"
      state={{ status: "ready", form }}
      onRetry={noop}
      onSelect={noop}
      onToggleEffect={noop}
      onSave={noop}
    />,
  );
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function setup(respond: () => Response | Promise<Response>) {
  const calls: [string, RequestInit | undefined][] = [];
  const api = createThemeApi((async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch);
  return { api, calls, publish: vi.fn() };
}

async function save(t: ReturnType<typeof setup>, form: ThemeForm, orgId: string | null = "org-1") {
  return runSave({
    form: startSave(form)!,
    put: t.api.put,
    publish: t.publish,
    orgId: orgId ?? undefined,
  });
}

describe("theme flow", () => {
  it("load: GET gives the saved season and the markup shows it", async () => {
    const t = setup(() => jsonRes({ season: "christmas" }));
    const r = await t.api.get();
    expect(r.ok && r.value).toEqual({ season: "christmas", effects: [] });
    const html = markup(initialForm(r.ok ? r.value : NONE));
    expect(html).toContain('<option value="christmas" selected="">');
    expect(html).toContain(themeCopy.current("Christmas"));
  });

  it("preview: choosing a season on a None form shows it on both panels and enables Save", () => {
    const html = markup(selectDraft(initialForm(NONE), "christmas"));
    expect(html.match(/data-season="christmas"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
  });

  it("save success: PUT, form saved, publish once, status shown", async () => {
    const t = setup(() => jsonRes(CH_ALL));
    const form = await save(t, selectDraft(initialForm(NONE), "christmas"));
    expect(t.calls[0][1]?.method).toBe("PUT");
    expect(t.publish).toHaveBeenCalledExactlyOnceWith("org-1", CH_ALL);
    expect(form.status).toBe("saved");
    const html = markup(form);
    expect(html).toMatch(/role="status"[^>]*>Theme saved/);
    expect(html).toMatch(/<button[^>]*disabled=""/);
  });

  it("save off: PUT null, publish null, off message", async () => {
    const t = setup(() => jsonRes(NONE));
    const form = await save(t, selectDraft(initialForm(CH_ALL), ""));
    expect(t.calls[0][1]?.body).toBe('{"season":null,"effects":[]}');
    expect(t.publish).toHaveBeenCalledExactlyOnceWith("org-1", NONE);
    expect(markup(form)).toContain(themeCopy.savedOff);
  });

  it.each([
    ["403", () => jsonRes({ error: { code: "forbidden" } }, 403), "forbidden"],
    ["422", () => jsonRes({ error: { code: "invalid_season" } }, 422), "invalid_season"],
    ["throw", () => Promise.reject(new Error("net")) as unknown as Response, "unavailable"],
  ])("save failure (%s): nothing published, saved kept, alert shown", async (_n, respond, code) => {
    const t = setup(respond);
    const form = await save(t, selectDraft(initialForm(CH_ALL), ""));
    expect(t.publish).not.toHaveBeenCalled();
    expect(form).toMatchObject({
      saved: CH_ALL,
      draft: NONE,
      status: "error",
      errorCode: code,
    });
    const html = markup(form);
    expect(html).toContain('role="alert"');
    expect(html).toContain(apiErrorMessage(code).replaceAll("'", "&#x27;"));
    expect(html).toContain(themeCopy.current("Christmas"));
  });

  it("save effects: pick christmas, turn snowfall off, PUT {season, effects}, publish with the server state", async () => {
    const t = setup(() => jsonRes(CH_COLD));
    const form = await save(
      t,
      toggleEffect(selectDraft(initialForm(NONE), "christmas"), "snowfall", false),
    );
    expect(t.calls[0][1]?.body).toBe('{"season":"christmas","effects":["season-cursor"]}');
    expect(t.publish).toHaveBeenCalledExactlyOnceWith("org-1", CH_COLD);
    expect(form).toMatchObject({ saved: CH_COLD, draft: CH_COLD, status: "saved" });
  });

  it("no orgId: saves but does not publish", async () => {
    const t = setup(() => jsonRes(CH_ALL));
    const form = await save(t, selectDraft(initialForm(NONE), "christmas"), null);
    expect(form.status).toBe("saved");
    expect(t.publish).not.toHaveBeenCalled();
  });
});
