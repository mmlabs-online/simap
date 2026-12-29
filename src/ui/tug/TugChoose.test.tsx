import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TugMyState } from "@/lib/tug/play";
import { TugChoose, TugChooseFooter } from "./TugChoose";
import { CLOSED_TUG, preselect, type TugState } from "./play-flow";
import { ME } from "./tug-fixtures";

const LADDER: TugMyState = {
  ...ME,
  opponents: ME.opponents.map((o, i) => ({
    ...o,
    state: i === 0 ? "beaten" : i === 1 ? "open" : "locked",
  })),
};

const state = (me: TugMyState, p: Partial<TugState> = {}): TugState => ({
  ...CLOSED_TUG,
  phase: "choosing",
  me,
  selected: preselect(me.opponents, null),
  ...p,
});

const noop = () => {};
const body = (s: TugState) =>
  renderToStaticMarkup(<TugChoose state={s} onSelect={noop} onHold={noop} onRetry={noop} />);
const footer = (s: TugState) =>
  renderToStaticMarkup(<TugChooseFooter state={s} onPay={noop} onRetry={noop} />);
const rows = (html: string) => html.split("<label").slice(1);
const payOff = (html: string) => /<button[^>]*\sdisabled=""/.test(html);

describe("choose sheet", () => {
  it("shows beaten, open and locked opponents and preselects the open one", () => {
    const [cat, buffalo, monkey] = rows(body(state(LADDER)));
    expect(cat).toContain("Beaten this week · pays nothing");
    expect(buffalo).toContain("Pays 100 cookies");
    expect(buffalo).toContain('checked=""');
    expect(monkey).toContain("Locked · beat the buffalo first");
    expect(monkey).toContain('disabled=""');
    expect(cat).not.toContain('checked=""');
    expect(body(state(LADDER))).toContain("Your balance: 500 cookies");
    expect(body(state(LADDER))).toContain("Cookies have no cash value");
  });

  it("says above Pay that a beaten opponent pays nothing", () => {
    const html = footer(state(LADDER, { selected: "cat" }));
    const line = html.indexOf(
      "You already beat the sleepy cat this week. This match pays nothing.",
    );
    expect(line).toBeGreaterThan(-1);
    expect(html.indexOf("Pay 50 cookies")).toBeGreaterThan(line);
    expect(footer(state(LADDER))).not.toContain("pays nothing");
    expect(payOff(footer(state(LADDER)))).toBe(false);
  });

  it.each([
    [{ pointsOn: false }, "Cookies are not turned on"],
    [{ eventRunning: true }, "event"],
    [{ canPlay: false }, "This account can&#x27;t play."],
    [{ balance: 10 }, "You need 50 cookies to play."],
    [{ busyUntil: "2026-12-29T00:00:10.000Z" }, "Your last match is not over yet."],
  ])("turns Pay off with the reason: %j", (patch, words) => {
    const html = footer(state({ ...ME, ...patch }));
    expect(payOff(html)).toBe(true);
    expect(html).toContain(words);
  });

  it("says why nothing is chosen with all five beaten", () => {
    const me = { ...ME, opponents: ME.opponents.map((o) => ({ ...o, state: "beaten" as const })) };
    const words = "You beat all five this week. Another match costs 50 cookies and pays nothing.";
    const none = footer(state(me));
    expect(none).toContain(words);
    expect(payOff(none)).toBe(true);
    expect(footer(state(me, { selected: "cat" }))).not.toContain(words);
    // Another reason for Pay being off is said instead.
    expect(footer(state({ ...me, balance: 10 }))).not.toContain(words);
  });

  it("shows the reason of a refused start and locks the choices while paying", () => {
    expect(footer(state(ME, { error: "machine_busy" }))).toContain("This machine is busy");
    const paying = state(ME, { phase: "paying" });
    expect(footer(paying)).toContain("Starting…");
    expect(payOff(footer(paying))).toBe(true);
    expect(body(paying)).toMatch(/<fieldset[^>]*disabled/);
    expect(body(paying)).toMatch(/role="switch"[^>]*disabled/);
  });

  it("uses the Hold to play words with the switch on", () => {
    expect(footer(state(ME, { hold: true }))).toContain("Let go to stop a hard pull.");
  });

  it("shows loading and a failed read", () => {
    expect(body({ ...CLOSED_TUG, phase: "choosing" })).toContain("Loading…");
    const failed = body({ ...CLOSED_TUG, phase: "choosing", loadFailed: true });
    expect(failed).toContain("We could not load this.");
    expect(failed).toContain("Try again");
  });
});

describe("choose footer, bad network", () => {
  const paying = (p: Partial<TugState>) => footer(state(ME, { phase: "paying", ...p }));

  it("shows an unconfirmed start, then Try again", () => {
    expect(paying({})).not.toContain("could not confirm");
    const retrying = paying({ net: "retrying" });
    expect(retrying).toContain("We could not confirm the start. Trying again…");
    expect(payOff(retrying)).toBe(true);
    const stuck = paying({ net: "stuck" });
    expect(stuck).toContain("Try again: you pay only once.");
    expect(stuck).toContain(">Try again</button>");
    expect(payOff(stuck)).toBe(false);
  });

  it("offers a reload for old game rules, in place of Pay", () => {
    const html = footer(state(ME, { error: "tug_rules_changed" }));
    expect(html).toContain("Reload the page and try again.");
    expect(html).toContain(">Reload</button>");
    expect(html).not.toContain("Pay 50 cookies");
  });

  it("says how long the last match still runs", () => {
    const me = { ...ME, busyUntil: "2026-12-29T00:00:10.000Z" };
    expect(footer(state(me, { busySeconds: 7 }))).toContain(
      "Your last match is not over yet. Try again in 7 s.",
    );
  });
});
