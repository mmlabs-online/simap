import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { initialForm, setField, type PointsForm } from "./points-state";
import { PointsSettingsView, type PointsViewState } from "./PointsSettingsView";

const noop = () => {};
const render = (state: PointsViewState, access: "ok" | "forbidden" = "ok") =>
  renderToStaticMarkup(
    <PointsSettingsView
      access={access}
      state={state}
      onRetry={noop}
      onToggle={noop}
      onText={noop}
      onCutoff={noop}
      onSave={noop}
    />,
  );
const ready = (form: PointsForm) => render({ status: "ready", form });
const clean = initialForm(POINTS_DEFAULTS);
const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("PointsSettingsView", () => {
  it("uses the Cookies wording and no cookie icon (Admin)", () => {
    const html = unescape(ready(clean));
    expect(html).toContain(">Cookies<");
    expect(html).toContain("Turn cookies on for this organization");
    expect(html).toContain("Cookies per send");
    expect(html).not.toContain("cookie.png");
  });

  it("forbidden: no-access alert, no form", () => {
    const html = render({ status: "loading" }, "forbidden");
    expect(html).toContain(pointsCopy.noAccess);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });
  it("footer is after the form, outside it, and absent when forbidden", () => {
    const withFooter = (access: "ok" | "forbidden") =>
      renderToStaticMarkup(
        <PointsSettingsView
          access={access}
          state={{ status: "ready", form: clean }}
          onRetry={noop}
          onToggle={noop}
          onText={noop}
          onCutoff={noop}
          onSave={noop}
          footer={<div id="the-footer" />}
        />,
      );
    const html = withFooter("ok");
    expect(html.indexOf("the-footer")).toBeGreaterThan(html.indexOf("</form>"));
    expect(withFooter("forbidden")).not.toContain("the-footer");
  });
  it("loading and error states", () => {
    expect(render({ status: "loading" })).toContain('aria-busy="true"');
    const html = render({ status: "error", errorCode: "forbidden" });
    expect(unescape(html)).toContain(apiErrorMessage("forbidden"));
    expect(html).toContain(pointsCopy.retry);
    expect(html).not.toContain("<form");
  });
  it("labels: every input and select has a label, switches and groups are marked up", () => {
    const html = ready(clean);
    const controls = [...html.matchAll(/<(?:input|select) [^>]*>/g)]
      .map((m) => m[0])
      .filter((t) => !t.includes('role="switch"'));
    expect(controls).toHaveLength(14);
    for (const c of controls) {
      const id = /id="([^"]+)"/.exec(c)![1];
      expect(html).toContain(`<label for="${id}"`);
    }
    const switches = html.match(/<input [^>]*role="switch"[^>]*>/g)!;
    expect(switches).toHaveLength(6);
    for (const s of switches) expect(s).toContain("aria-describedby=");
    expect(html.match(/<fieldset/g)).toHaveLength(7);
    expect(html.match(/<legend/g)).toHaveLength(7);
    expect(html).toContain('inputMode="numeric"');
  });
  it("the event ranking switch has its label and hint, off by default, checked when on", () => {
    const eventSwitch = (html: string) =>
      /<input [^>]*role="switch"[^>]*>/.exec(html.split("<fieldset")[2])![0];
    const off = unescape(ready(clean));
    expect(off).toContain("Show the event ranking");
    expect(off).toContain(
      "two event boards: the cookies each member has now, and cookies received from colleagues since Dec 24, 2026, 00:00 (UTC+7)",
    );
    expect(eventSwitch(off)).not.toContain('checked=""');
    expect(eventSwitch(ready(setField(clean, "eventRankingOn", true)))).toContain('checked=""');
  });

  it("first check-in rule sits before the early bonus, off, 2", () => {
    const html = unescape(ready(clean));
    const first = html.indexOf(">First check-in<");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(html.indexOf(">Early check-in bonus<"));
    const sw = /<input [^>]*role="switch"[^>]*>/.exec(
      html.slice(html.indexOf(">Automatic cookies<")),
    )![0];
    expect(sw).not.toContain('checked=""');
    expect(html.replace(/<[^>]*>/g, "")).toContain("First check-in Cookies");
    expect(html).toMatch(/<input [^>]*value="2"[^>]*>/);
  });
  it("cutoff is a select with UTC+7 in label and hint, 09:00 selected", () => {
    const html = ready(clean);
    expect(html).toContain(pointsCopy.cutoff.label);
    expect(pointsCopy.cutoff.label).toContain("UTC+7");
    expect(pointsCopy.cutoff.hint).toContain("UTC+7");
    expect(html).toContain('<option value="540" selected="">09:00</option>');
    expect(html.match(/<option /g)).toHaveLength(96);
    expect(html).toContain(pointsCopy.kudosNote);
  });
  it("shows the defaults and the master switch off", () => {
    const html = ready(clean);
    expect(html).toContain('value="50"');
    expect(html).toContain('value="300"');
    expect(html).toContain('value="500"');
    expect(/role="switch"[^>]*checked=""/.test(html.split("<fieldset")[1])).toBe(false);
  });
  it("field errors: text under the field, aria-invalid, aria-describedby, Save disabled", () => {
    const html = ready(setField(clean, "kudosPoints", "1001"));
    const input = /<input [^>]*value="1001"[^>]*>/.exec(html)![0];
    expect(input).toContain('aria-invalid="true"');
    const ids = /aria-describedby="([^"]+)"/.exec(input)![1].split(" ");
    const msg = pointsCopy.errors.whole(1, 1000);
    expect(
      ids.some((id) =>
        html.includes(`<p id="${id}" class="text-label font-semibold text-danger">${msg}</p>`),
      ),
    ).toBe(true);
    expect(/<button [^>]*disabled=""/.test(html)).toBe(true);
  });
  it("Save is disabled while clean and enabled when dirty and valid", () => {
    expect(/<button [^>]*disabled=""/.test(ready(clean))).toBe(true);
    expect(/<button [^>]*disabled=""/.test(ready(setField(clean, "enabled", true)))).toBe(false);
  });
  it("form-level error is an alert; saved status is role=status", () => {
    const err = {
      ...setField(clean, "enabled", true),
      status: "error" as const,
      errorCode: "invalid_points",
    };
    expect(unescape(ready(err))).toContain(apiErrorMessage("invalid_points"));
    expect(ready(err)).toContain('role="alert"');
    const saved = { ...clean, status: "saved" as const };
    expect(ready(saved)).toContain(`role="status"`);
    expect(ready(saved)).toContain(pointsCopy.saved);
  });
  it("saving: button busy", () => {
    const f = { ...setField(clean, "enabled", true), status: "saving" as const };
    const html = ready(f);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(pointsCopy.saving);
  });
  it("every control has a distinct label; rule points inputs name their rule", () => {
    const html = ready(clean);
    const labels = [...html.matchAll(/<label for="[^"]*"[^>]*>(.*?)<\/label>/g)].map((m) =>
      unescape(
        m[1]
          .replace(/<[^>]*>/g, "")
          .replace(/\s+/g, " ")
          .trim(),
      ),
    );
    expect(labels).toHaveLength(14);
    expect(new Set(labels).size).toBe(14);
    for (const rule of [
      pointsCopy.rules.checkinFirst,
      pointsCopy.rules.checkinEarly,
      pointsCopy.rules.deviceReturnOnTime,
      pointsCopy.rules.profileComplete,
    ]) {
      expect(labels).toContain(`${rule.label} ${pointsCopy.rules.pointsLabel}`);
    }
  });
});
