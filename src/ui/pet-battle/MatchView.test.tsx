import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { phaseAt } from "@/lib/pet-battle/phase";
import type { FighterBattle } from "@/lib/pet-battle/view";
import * as fx from "./battle-fixtures";
import { matchView } from "./MatchView";
import { IDLE_PLAY, type PlayState } from "./play-flow";

vi.mock("./PetFigure", () => ({
  PetFigure: (p: { name: string }) => <span aria-label={p.name} />,
}));

const t = (s: number) => Date.parse(fx.FIXTURE_NOW) + s * 1000;
function render(battle: FighterBattle, at = 1, play: PlayState = IDLE_PLAY) {
  const noop = () => {};
  const view = matchView({
    battle,
    phase: phaseAt(battle, t(at)),
    serverMs: t(at),
    play,
    onChoose: noop,
    onAskGiveUp: noop,
    onKeepFighting: noop,
    onGiveUp: noop,
  });
  return renderToStaticMarkup(
    <>
      {view.body}
      {view.footer}
    </>,
  ).replaceAll("&#x27;", "'");
}
const moveButtons = (html: string) => html.match(/<button[^>]*data-move=.*?<\/button>/g) ?? [];

const moves = { challenger: "attack", opponent: "special" } as const;
const r1 = fx.pastRound(1, moves, { challenger: 0, opponent: 1 }, -12);
const r2 = fx.pastRound(
  2,
  { challenger: null, opponent: "guard" },
  { challenger: 1, opponent: 0 },
  -2,
);
const third = fx.fighterBattle({ no: 3, opensIn: 0, past: [r1, r2] });

describe("match view", () => {
  it("pets, names, round, countdown, pot, past rounds newest first", () => {
    const html = render(third, 1.5);
    expect(html).toContain('aria-label="Shiba"');
    expect(html).toContain('aria-label="Black cat"');
    expect(html).toContain("Lan");
    expect(html).toContain("Round 3 of 10");
    expect(html).toMatch(/role="timer"[^>]*>7 s left</);
    expect(html).toContain("Pot: 20 cookies");
    expect(html.indexOf("Round 2<")).toBeLessThan(html.indexOf("Round 1<"));
    expect(html).toContain("You didn't choose. You lose 1 heart.");
    expect(html).toContain("Lan loses 1 heart.");
  });

  it('"Choosing" and "Ready", and no opponent move before the round resolves', () => {
    expect(render(fx.fighterBattle())).toContain(">Choosing<");
    const ready = render(fx.fighterBattle({ opponentReady: true }));
    expect(ready).toContain(">Ready<");
    expect(ready).not.toContain(">Choosing<");
    expect(ready).not.toMatch(/Lan: (Rock|Paper|Scissors)/);
  });

  it("icon and word: every button has its icon, word, key number and what it beats", () => {
    const [attack, guard, special] = moveButtons(render(fx.fighterBattle()));
    for (const [html, icon, key, word, beats, damage] of [
      [attack, "attack", "1", "Rock", "Scissors", "1 heart"],
      [guard, "guard", "2", "Paper", "Rock", "1 heart"],
      [special, "special", "3", "Scissors", "Paper", "2 hearts"],
    ]) {
      expect(html).toContain(`data-hand="${icon}"`);
      expect(html).toContain(`>${key}</span>${word}<`);
      expect(html).toContain(`Beats ${beats}<`);
      expect(html).toContain(`>${damage}<`);
      expect(html).toContain('aria-disabled="false"');
    }
  });

  it("the chosen one has a check and Your choice, sent or read", () => {
    const pick = { matchId: fx.FIXTURE_MATCH_ID, round: 1, move: "guard" as const };
    for (const html of [
      render(fx.fighterBattle(), 1, { ...IDLE_PLAY, pick }),
      render(fx.fighterBattle({ yourMove: "guard" })),
    ]) {
      const [attack, guard] = moveButtons(html);
      expect(guard).toContain(">check<");
      expect(guard).toContain("Your choice");
      expect(guard).toContain('aria-pressed="true"');
      expect(attack).not.toContain("Your choice");
      expect(attack).toContain('aria-disabled="true"');
    }
    // A pick of an earlier round is not shown.
    expect(render(third, 1, { ...IDLE_PLAY, pick })).not.toContain("Your choice");
  });

  it("unavailable moves use aria-disabled, never disabled", () => {
    const html = render(fx.fighterBattle({ opensIn: 5 }));
    expect(html).toContain("Starts in 4 s");
    expect(moveButtons(html).every((b) => b.includes('aria-disabled="true"'))).toBe(true);
    expect(html).not.toMatch(/\sdisabled(=|>|\s)/);
  });

  it("the reveal shows both moves and the outcome; the final one has no controls", () => {
    const next = fx.fighterBattle({ no: 2, opensIn: 2, past: [r1] });
    const html = render(next, 0);
    expect(html).toContain("Round 1 of 10");
    expect(html).toContain("Next round in 2 s");
    expect(html).toContain("Lan loses 1 heart.");
    expect(moveButtons(html)).toHaveLength(3);
    const last = fx.endedBattle(
      { outcome: "win", winner: "challenger" },
      { past: [fx.pastRound(1, moves, { challenger: 0, opponent: 1 }, 0)] },
    );
    expect(render(last)).not.toContain("<button");
  });

  it("the give-up question keeps the moves usable", () => {
    const giveUp = { matchId: fx.FIXTURE_MATCH_ID, step: "asking" as const };
    const html = render(fx.fighterBattle(), 1, { ...IDLE_PLAY, giveUp });
    expect(html).toContain("Give up? Lan wins and you lose your stake of 10 cookies.");
    expect(html).toContain("Yes, give up");
    expect(html).toContain("Keep fighting");
    expect(moveButtons(html).every((b) => b.includes('aria-disabled="false"'))).toBe(true);
  });

  it("a note shows for its round only", () => {
    const note = { matchId: fx.FIXTURE_MATCH_ID, round: 1, kind: "late" as const };
    expect(render(fx.fighterBattle(), 1, { ...IDLE_PLAY, note })).toContain("Too late");
    expect(render(third, 1, { ...IDLE_PLAY, note })).not.toContain("Too late");
  });

  it("an unsent move is explained at the reveal, unless the server has it after all", () => {
    const note = { matchId: fx.FIXTURE_MATCH_ID, round: 2, kind: "unsent" as const };
    const play = { ...IDLE_PLAY, note };
    const text = "Couldn't send your move in time.";
    const next = fx.fighterBattle({ no: 3, opensIn: 2, past: [r1, r2] });
    expect(render(next, 0, play)).toContain(text);
    const recorded = fx.pastRound(2, moves, { challenger: 0, opponent: 1 }, -2);
    const got = fx.fighterBattle({ no: 3, opensIn: 2, past: [r1, recorded] });
    expect(render(got, 0, play)).not.toContain(text);
    const last = fx.endedBattle({ outcome: "win", winner: "opponent" }, { past: [r1, r2] }, -2);
    expect(render(last, -1, play)).toContain(text);
  });

  it("no animation class or style, and no live region of its own", () => {
    const html = render(third);
    expect(html).not.toMatch(/animat/);
    expect(html).not.toContain("aria-live");
    expect(html).not.toContain('role="status"');
  });
});
