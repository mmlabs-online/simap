import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { petBattleCopy } from "../copy/pet-battle";
import { PetBattleHost } from "./PetBattleHost";
import type { PetBattle } from "./usePetBattle";

/**
 * The check-in page leaves the host out while the tug-of-war sheet is open (SIM-295.1). What arrives meanwhile is kept
 * by `usePetBattle`, so a host mounted afterwards has to show it from its first render.
 */
describe("PetBattleHost mounted after its sheet was asked for", () => {
  const battle = {
    sheet: { kind: "ended", reason: "gone" },
    flow: { failure: null, busy: null },
    clock: null,
    play: {},
    chip: null,
    close: () => {},
  } as unknown as PetBattle;

  it("shows the sheet at once", () => {
    const html = renderToStaticMarkup(<PetBattleHost battle={battle} />);
    expect(html).toContain("<dialog");
    expect(html).toContain(petBattleCopy.sheet.titles.closed);
  });

  it("shows the chip of a running battle", () => {
    const html = renderToStaticMarkup(
      <PetBattleHost battle={{ ...battle, sheet: { kind: "closed" }, chip: () => {} }} />,
    );
    expect(html).toContain("data-battle-chip");
  });
});
