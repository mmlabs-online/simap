import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import { apiErrorMessage } from "../copy/api";
import { themeCopy } from "../copy/theme";
import { createThemeApi } from "./theme-api";
import { initialForm, runSave, selectDraft, startSave, type ThemeForm } from "./theme-state";
import { ThemeSettingsView } from "./ThemeSettingsView";

const noop = () => {};
const markup = (form: ThemeForm) =>
  renderToStaticMarkup(
    <ThemeSettingsView
      access="ok"
      state={{ status: "ready", form }}
      onRetry={noop}
      onSelect={noop}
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
    expect(r.ok && r.value).toBe("christmas");
    const html = markup(initialForm(r.ok ? r.value : null));
    expect(html).toContain('<option value="christmas" selected="">');
    expect(html).toContain(themeCopy.current("Christmas"));
  });

  it("preview: choosing a season on a None form shows it on both panels and enables Save", () => {
    const html = markup(selectDraft(initialForm(null), "christmas"));
    expect(html.match(/data-season="christmas"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
  });

  it("save success: PUT, form saved, publish once, status shown", async () => {
    const t = setup(() => jsonRes({ season: "christmas" }));
    const form = await save(t, selectDraft(initialForm(null), "christmas"));
    expect(t.calls[0][1]?.method).toBe("PUT");
    expect(t.publish).toHaveBeenCalledExactlyOnceWith("org-1", "christmas");
    expect(form.status).toBe("saved");
    const html = markup(form);
    expect(html).toMatch(/role="status"[^>]*>Theme saved/);
    expect(html).toMatch(/<button[^>]*disabled=""/);
  });

  it("save off: PUT null, publish null, off message", async () => {
    const t = setup(() => jsonRes({ season: null }));
    const form = await save(t, selectDraft(initialForm("christmas"), ""));
    expect(t.calls[0][1]?.body).toBe('{"season":null}');
    expect(t.publish).toHaveBeenCalledExactlyOnceWith("org-1", null);
    expect(markup(form)).toContain(themeCopy.savedOff);
  });

  it.each([
    ["403", () => jsonRes({ error: { code: "forbidden" } }, 403), "forbidden"],
    ["422", () => jsonRes({ error: { code: "invalid_season" } }, 422), "invalid_season"],
    ["throw", () => Promise.reject(new Error("net")) as unknown as Response, "unavailable"],
  ])("save failure (%s): nothing published, saved kept, alert shown", async (_n, respond, code) => {
    const t = setup(respond);
    const form = await save(t, selectDraft(initialForm("christmas"), ""));
    expect(t.publish).not.toHaveBeenCalled();
    expect(form).toMatchObject({
      saved: "christmas",
      draft: null,
      status: "error",
      errorCode: code,
    });
    const html = markup(form);
    expect(html).toContain('role="alert"');
    expect(html).toContain(apiErrorMessage(code).replaceAll("'", "&#x27;"));
    expect(html).toContain(themeCopy.current("Christmas"));
  });

  it("no orgId: saves but does not publish", async () => {
    const t = setup(() => jsonRes({ season: "christmas" }));
    const form = await save(t, selectDraft(initialForm(null), "christmas"), null);
    expect(form.status).toBe("saved");
    expect(t.publish).not.toHaveBeenCalled();
  });
});
