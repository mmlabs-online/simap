import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { POINTS_PATH } from "@/lib/nav";
import type { PetBattleArena, PetBattleView } from "@/lib/pet-battle/settings";
import { petBattleCopy as copy } from "../copy/pet-battle";
import { initialForm, setField, type PetBattleForm } from "./pet-battle-state";
import { PetBattleSection } from "./PetBattleSection";

const view = (over: Partial<PetBattleView> = {}): PetBattleView => ({
  settings: { enabled: true, maxStake: 20, dailyStakeCap: 50 },
  pointsOn: true,
  arenas: [],
  ...over,
});
const arena = (roomCode: string, roomDisabled = false): PetBattleArena => ({
  roomCode,
  roomName: `Room ${roomCode}`,
  roomDisabled,
});
const render = (form: PetBattleForm) =>
  renderToStaticMarkup(
    <PetBattleSection form={form} onChange={() => {}} onSave={() => {}} />,
  ).replaceAll("&#x27;", "'");
const attr = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
const inputs = (html: string) => html.match(/<input[^>]*>/g)!;

describe("PetBattleSection", () => {
  it("the heading names the form; the switch and both fields are labelled", () => {
    const html = render(initialForm(view()));
    const heading = /<h2 id="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`aria-labelledby="${heading}"`);
    const [sw, stake, cap] = inputs(html);
    expect(attr(sw!, "role")).toBe("switch");
    expect(html).toContain(copy.enabled.label);
    expect(html).toContain(`for="${attr(stake!, "id")}"`);
    expect(html).toContain(`for="${attr(cap!, "id")}"`);
    expect(html).toContain(copy.maxStake.label);
    expect(html).toContain(copy.dailyCap.label);
  });

  it("a field error is linked to its input", () => {
    const html = render(setField(initialForm(view()), "maxStake", "60"));
    const cap = inputs(html)[2]!;
    const errorId = new RegExp(`<p id="([^"]+)"[^>]*>${copy.errors.capBelowStake}<`).exec(html)![1];
    expect(attr(cap, "aria-invalid")).toBe("true");
    expect(attr(cap, "aria-describedby")!.split(" ")).toContain(errorId);
  });

  it("points off: the switch is unchecked and disabled, with the hint and the link", () => {
    const html = render(initialForm(view({ pointsOn: false })));
    const [sw, stake] = inputs(html);
    expect(sw).toContain("disabled");
    expect(sw).not.toContain('checked=""');
    expect(stake).not.toContain('disabled=""');
    const hintId = new RegExp(`<p id="([^"]+)"[^>]*><span>${copy.pointsOff.hint}<`).exec(html)![1];
    expect(attr(sw!, "aria-describedby")!.split(" ")).toContain(hintId);
    expect(html).toContain(`href="${POINTS_PATH}"`);
  });

  it("arena states: one, several, a disabled one, only disabled, none", () => {
    const at = (arenas: PetBattleArena[]) => render(initialForm(view({ arenas })));
    expect(at([arena("C302")])).toContain("Arena in C302");
    expect(at([arena("C302"), arena("C401")])).toContain("Arenas in C302, C401");
    const mixed = at([arena("C210", true), arena("C302")]);
    expect(mixed).toContain("Arena in C302");
    expect(mixed).toContain(copy.arenas.closed(["C210"]));
    expect(mixed).not.toContain(copy.arenas.allClosed);
    const closed = at([arena("C210", true)]);
    expect(closed).toContain(copy.arenas.closed(["C210"]));
    expect(closed).toContain(copy.arenas.allClosed);
    const none = at([]);
    expect(none).toContain(copy.arenas.none);
    expect(none).toContain('href="/rooms"');
  });

  it("saving, saved and error", () => {
    const form = initialForm(view());
    expect(render({ ...form, status: "saving" })).toContain(copy.saving);
    expect(render({ ...form, status: "saved" })).toContain(copy.saved);
    const failed = render({ ...form, status: "error", errorCode: "unavailable" });
    expect(failed).toContain('role="alert"');
  });
});
