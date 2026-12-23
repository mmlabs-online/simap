import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FighterBattle } from "@/lib/pet-battle/view";
import * as fx from "./battle-fixtures";
import { resultView } from "./ResultView";

vi.mock("../roomlayout/useWornSheets", () => ({ useWornSheets: (base: unknown) => base }));

const render = (battle: FighterBattle) => {
  const view = resultView({ battle, onClose: () => {} });
  return renderToStaticMarkup(
    <>
      {view.body}
      {view.footer}
    </>,
  ).replaceAll("&#x27;", "'");
};

describe("result view", () => {
  it.each([
    ["win", "win", "challenger", "You won!", "You take the pot of 20 cookies."],
    ["loss", "win", "opponent", "You lost.", "You lose your stake of 10 cookies."],
    ["won by forfeit", "forfeit", "challenger", "You won! Lan forfeited.", "pot of 20 cookies."],
    ["lost by forfeit", "forfeit", "opponent", "You forfeited the battle.", "stake of 10 cookies."],
    ["draw", "draw", null, "It's a draw.", "Your stake of 10 cookies was returned."],
    ["void", "void", null, "No contest.", "Your stake of 10 cookies was returned."],
  ] as const)("%s", (_, outcome, winner, title, money) => {
    const html = render(fx.endedBattle({ outcome, winner }));
    expect(html).toContain(title);
    expect(html).toContain(money);
    expect(html).toContain("Done");
    expect(html).not.toContain('role="status"');
  });

  it("1 cookie and 2 cookies", () => {
    const one = { stake: 1, pot: 2 };
    const won = fx.endedBattle({ outcome: "win", winner: "challenger" }, one);
    expect(render(won)).toContain("pot of 2 cookies.");
    const lost = fx.endedBattle({ outcome: "win", winner: "opponent" }, one);
    expect(render(lost)).toContain("stake of 1 cookie.");
  });
});
