import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { POINTS_PATH } from "@/lib/nav";
import { TUG_FEE, TUG_OPPONENTS } from "@/lib/tug/rules";
import type { TugRoom, TugSettingsView } from "@/lib/tug/settings";
import { apiErrorMessage } from "../copy/api";
import { cookies } from "../copy/cookies";
import { tugSettingsCopy as copy, tugOpponentNames } from "../copy/tug";
import { TugSection } from "./TugSection";
import { initialForm, setEnabled, settleSave, startSave, type SwitchForm } from "./xidach-state";

const view = (over: Partial<TugSettingsView> = {}): TugSettingsView => ({
  enabled: true,
  pointsOn: true,
  eventRunning: false,
  rooms: [],
  ...over,
});
const room = (roomCode: string, machines = 1, roomDisabled = false): TugRoom => ({
  roomCode,
  roomName: `Room ${roomCode}`,
  roomDisabled,
  machines,
});
const render = (form: SwitchForm<TugSettingsView>) =>
  renderToStaticMarkup(<TugSection form={form} onChange={() => {}} onSave={() => {}} />).replaceAll(
    "&#x27;",
    "'",
  );
const attr = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
const sw = (html: string) => /<input[^>]*>/.exec(html)![0];
/** The texts of the elements the switch is described by. */
const described = (html: string) =>
  attr(sw(html), "aria-describedby")!
    .split(" ")
    .map((id) => new RegExp(`id="${id}"[^>]*>(.*?)</(?:p|span)>`).exec(html)![1]!);

describe("TugSection", () => {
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

  it("shows the fee and the five name and reward pairs, with no input but the switch", () => {
    const html = render(initialForm(view()));
    expect(html).toContain(`One play costs ${cookies(TUG_FEE)}<`);
    expect(TUG_OPPONENTS).toHaveLength(5);
    for (const o of TUG_OPPONENTS) {
      expect(html).toMatch(
        new RegExp(`<dt>${tugOpponentNames[o.id]}</dt><dd[^>]*>${cookies(o.reward)}</dd>`),
      );
    }
    expect(html.match(/<input|<select|<textarea/g)).toHaveLength(1);
  });

  it("rooms: one machine, several, two rooms, a disabled one, only disabled, none", () => {
    const at = (...rooms: TugRoom[]) => render(initialForm(view({ rooms })));
    expect(at(room("C302"))).toContain("In C302 (1 machine)<");
    expect(at(room("C302", 3))).toContain("In C302 (3 machines)<");
    expect(at(room("C302", 3), room("C401"))).toContain("In C302 (3 machines), C401 (1 machine)<");
    const mixed = at(room("C210", 2, true), room("C302"));
    expect(mixed).toContain("In C302 (1 machine)<");
    expect(mixed).toContain("Closed, room disabled: C210 (2 machines)<");
    expect(mixed).not.toContain(copy.rooms.allClosed);
    expect(at(room("C210", 2, true))).toContain(copy.rooms.allClosed);
    expect(at()).toContain(copy.rooms.none);
    expect(at()).toContain('href="/rooms"');
  });

  it("the event note shows only while the event ranking is on, and describes the switch", () => {
    expect(render(initialForm(view()))).not.toContain(copy.eventRunning);
    for (const enabled of [true, false]) {
      const html = render(initialForm(view({ eventRunning: true, enabled })));
      expect(described(html)).toEqual([copy.enabled.hint, copy.eventRunning]);
    }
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
