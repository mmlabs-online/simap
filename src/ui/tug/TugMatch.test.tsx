import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TugMode } from "@/lib/tug/match";
import type { TugEventKind } from "@/lib/tug/rules";
import { tugSheetCopy } from "../copy/tug";
import { CUE_ICON, TugMatch, TugMatchFooter } from "./TugMatch";
import type { TugGame } from "./play-flow";
import { game } from "./tug-fixtures";

const ART = { atlas: null, look: null };

/** A game at tick 20 with one event that warns or acts there. */
function at(kind: TugEventKind, stage: "warn" | "act", mode: TugMode): TugGame {
  const g = game({ mode, tick: 20, opponent: "dragon" });
  const actAt = stage === "warn" ? 25 : 15;
  return {
    ...g,
    match: { ...g.match, schedule: [{ kind, warnAt: 10, actAt, endAt: 40, force: 10 }] },
  };
}

const footer = (g: TugGame, p: { held?: boolean; reducedMotion?: boolean } = {}) =>
  renderToStaticMarkup(
    <TugMatchFooter game={g} held={!!p.held} button={{}} reducedMotion={!!p.reducedMotion} />,
  );
const body = (g: TugGame, reducedMotion = false) =>
  renderToStaticMarkup(<TugMatch game={g} art={ART} reducedMotion={reducedMotion} />);

const KINDS: TugEventKind[] = ["nap", "yank", "burst", "heavier"];
const CASES = KINDS.flatMap((kind) =>
  (["warn", "act"] as const).flatMap((stage) =>
    (["tap", "hold"] as const).map((mode) => [kind, stage, mode] as const),
  ),
);

describe("match view", () => {
  it.each(CASES)("%s %s in %s mode has a word and an icon", (kind, stage, mode) => {
    const html = footer(at(kind, stage, mode));
    const words = tugSheetCopy.cue[mode][kind][stage];
    expect(words).toBeTruthy();
    expect(html).toContain(words);
    expect(html).toContain(`>${CUE_ICON[kind]}</span>`);
  });

  it("shrinks the held button only with motion", () => {
    const g = game({ tick: 5 });
    expect(footer(g, { held: true })).toContain("scale-95");
    expect(footer(g, { held: true, reducedMotion: true })).not.toContain("scale-95");
    expect(footer(g, { held: true, reducedMotion: true })).toContain("bg-workspace-action-hover");
  });

  it("steps the member's legs and the opponent only with motion", () => {
    const g = { ...game({ tick: 10 }), pulls: 1 };
    g.match = { ...g.match, schedule: [] };
    expect(body(g)).toContain('data-tug-opponent="buffalo pull.1"');
    expect(body(g, true)).toContain('data-tug-opponent="buffalo pull.0"');
  });

  it("shows the countdown, then the seconds left, the rope and Braced", () => {
    const waiting = game({ countdown: 3 });
    expect(body(waiting)).toContain('data-tug-countdown="3"');
    // The how-to, one sentence a line.
    expect(footer(waiting)).toContain(">Tap to pull.</span>");
    expect(footer(waiting)).toContain(">Hold to stop a hard pull.</span>");
    expect(footer(waiting)).not.toContain("data-tug-cue");
    const g = game({ tick: 100 });
    g.match = { ...g.match, pos: 500, braced: true };
    const html = body(g);
    expect(html).toContain("10 s");
    expect(html).toContain("left:25%");
    expect(html).toContain("Braced");
  });

  it("says that a beaten opponent pays nothing", () => {
    expect(body(game())).toContain("Pays 100 cookies");
    const html = body({ ...game(), beaten: true });
    expect(html).toContain("Pays nothing");
    expect(html).not.toContain("Pays 100 cookies");
  });

  it("counts down on an opaque plate", () => {
    const plate = body(game({ countdown: 2 })).match(/data-tug-countdown="2" class="([^"]*)"/)![1];
    expect(plate).toContain("bg-text-primary");
    expect(plate).not.toContain("bg-scrim");
  });

  it("names the button for the mode", () => {
    expect(footer(game())).toContain("Tap to pull · hold to brace");
    expect(footer(game({ mode: "hold" }))).toContain("Hold to pull · let go to brace");
  });
});
