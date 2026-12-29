import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { POINTS_PATH } from "@/lib/nav";
import type { XidachSettingsView, XidachTable } from "@/lib/xidach/settings";
import { apiErrorMessage } from "../copy/api";
import { xidachSettingsCopy as copy } from "../copy/xidach";
import { initialForm, setEnabled, settleSave, startSave, type XidachForm } from "./xidach-state";
import { XidachSection } from "./XidachSection";

const view = (over: Partial<XidachSettingsView> = {}): XidachSettingsView => ({
  enabled: true,
  pointsOn: true,
  eventRunning: false,
  tables: [],
  ...over,
});
const table = (roomCode: string, roomDisabled = false, small = false): XidachTable => ({
  roomCode,
  roomName: `Room ${roomCode}`,
  roomDisabled,
  small,
});
const render = (form: XidachForm, offered?: string) =>
  renderToStaticMarkup(
    <XidachSection form={form} onChange={() => {}} onSave={() => {}} offered={offered} />,
  ).replaceAll("&#x27;", "'");
const attr = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
const count = (html: string, text: string) => html.split(text).length - 1;
const sw = (html: string) => /<input[^>]*>/.exec(html)![0];
/** The texts of the elements the switch is described by. */
const described = (html: string) =>
  attr(sw(html), "aria-describedby")!
    .split(" ")
    .map((id) => new RegExp(`id="${id}"[^>]*>(.*?)</(?:p|span)>`).exec(html)![1]!);

describe("XidachSection", () => {
  it("the heading names the form; the switch has its label and hint", () => {
    const html = render(initialForm(view()));
    const heading = /<h2 id="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`aria-labelledby="${heading}"`);
    expect(attr(sw(html), "role")).toBe("switch");
    expect(html).toContain(copy.enabled.label);
    expect(described(html)).toEqual([copy.enabled.hint]);
  });

  it("points off: unchecked and disabled, with the linked hint and link", () => {
    const html = render(initialForm(view({ pointsOn: false })));
    expect(sw(html)).not.toContain("checked=");
    expect(sw(html)).toContain("disabled=");
    expect(described(html).join()).toContain(copy.pointsOff.hint);
    expect(html).toContain(`href="${POINTS_PATH}"`);
  });

  it("tables: one, several, a disabled one, only disabled, none", () => {
    const at = (...tables: XidachTable[]) => render(initialForm(view({ tables })));
    expect(at(table("C302"))).toContain("Table in C302<");
    expect(at(table("C302"), table("C401"))).toContain("Tables in C302, C401<");
    const mixed = at(table("C210", true), table("C302"));
    expect(mixed).toContain("Table in C302<");
    expect(mixed).toContain(copy.tables.closed(["C210"]));
    expect(mixed).not.toContain(copy.tables.allClosed);
    expect(at(table("C210", true))).toContain(copy.tables.allClosed);
    expect(at()).toContain(copy.tables.none);
    expect(at()).toContain('href="/rooms"');
  });

  it("the event note shows only while the event ranking is on, and describes the switch", () => {
    expect(render(initialForm(view()))).not.toContain(copy.eventRunning);
    for (const enabled of [true, false]) {
      const html = render(initialForm(view({ eventRunning: true, enabled })));
      expect(described(html)).toEqual([copy.enabled.hint, copy.eventRunning]);
    }
  });

  it("small table hint: one line per small room, only when the large table is offered", () => {
    const tables = [table("C210", true, true), table("C302", false, true), table("C401")];
    const form = initialForm(view({ tables }));
    const hint = "Small table without chairs. Replace it with the new one to sit around it.";
    for (const shipped of [render(form), render(form, "table.xidach")]) {
      expect(shipped).not.toContain(hint);
    }
    const flipped = render(form, "table.xidach.large");
    expect(count(flipped, hint)).toBe(2);
    expect(flipped).toContain(`C210: ${hint}`);
    expect(flipped).toContain(`C302: ${hint}`);
    expect(flipped).not.toContain(`C401: ${hint}`);
  });

  it("saving, saved and error", () => {
    const saving = startSave(setEnabled(initialForm(view()), false))!;
    expect(render(saving)).toContain(copy.saving);
    expect(render(settleSave(saving, { ok: true, value: view() }))).toContain(copy.saved);
    const failed = render(settleSave(saving, { ok: false, code: "points_off" }));
    expect(failed).toContain('role="alert"');
    expect(failed).toContain(apiErrorMessage("points_off"));
  });
});
