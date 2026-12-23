import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { announceStep, arenaScene, type ArenaScene } from "@/lib/pet-battle/arena-scene";
import type { Side } from "@/lib/pet-battle/rules";
import type { BattleView, PastRound } from "@/lib/pet-battle/view";
import { petBattleCopy } from "../copy/pet-battle";
import * as fx from "../pet-battle/battle-fixtures";
import { announcement, ArenaAnnouncer, ArenaBoard, ArenaStateLine } from "./ArenaBoard";

const copy = petBattleCopy.map;
const T = Date.parse(fx.FIXTURE_NOW);
const at = { left: 0, top: 0, width: 200, height: 92, above: true, lift: 96 };
const scene = (b: BattleView, seconds = 0) => arenaScene(b, T + seconds * 1000)!;
/** The text of the board and of the state line. */
const markup = (s: ArenaScene) =>
  renderToStaticMarkup(
    <>
      <ArenaStateLine scene={s} />
      <ArenaBoard scene={s} at={at} />
    </>,
  );
const text = (s: ArenaScene) =>
  markup(s)
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");

const round = (o: Partial<PastRound> = {}): PastRound => ({
  ...fx.pastRound(
    1,
    { challenger: "attack", opponent: "guard" },
    { challenger: 1, opponent: 0 },
    -5,
  ),
  ...o,
});
const finished = (
  outcome: "win" | "forfeit" | "draw" | "void",
  winner: Side | null,
  base: BattleView = fx.spectatorBattle(),
): BattleView => ({
  ...base,
  status: "finished",
  round: null,
  past: [round()],
  result: { outcome, winner, endedAt: new Date(T - 3000).toISOString() },
});

describe("ArenaBoard", () => {
  it("open: name, pet and stake", () => {
    const out = text(scene(fx.spectatorOpenFixture));
    expect(out).toContain("Lan · Black cat · 10 cookies");
    expect(out).toContain("Lan·Black cat·10 cookies");
  });

  it("open: a long name is cut before the pet's, and the stake never", () => {
    const out = markup(scene(fx.spectatorOpenFixture));
    expect(out).toContain('<span class="min-w-0 truncate font-semibold">Lan</span>');
    expect(out).toContain('<span class="max-w-14 shrink-0 truncate">Black cat</span>');
    expect(out).toContain('<span class="shrink-0 font-semibold">10 cookies</span>');
  });

  it("each phase has its status", () => {
    const later = fx.spectatorBattle({
      round: {
        no: 1,
        opensAt: new Date(T + 3000).toISOString(),
        deadlineAt: new Date(T + 11_000).toISOString(),
      },
    });
    expect(text(scene(later))).toContain(copy.getReady);
    expect(text(scene(fx.spectatorBattle(), 1))).toContain(copy.choosing(1));
    const second = fx.spectatorBattle({
      past: [round()],
      round: {
        no: 2,
        opensAt: new Date(T - 1000).toISOString(),
        deadlineAt: new Date(T + 7000).toISOString(),
      },
    });
    const choosing = text(scene(second));
    expect(choosing).toContain(copy.choosing(2));
    expect(choosing).toContain(copy.lastRound(1));
  });

  it("icon and word for each move, No choice, the damage and No damage", () => {
    const shown = (moves: PastRound["moves"], damage: PastRound["damage"]) =>
      markup(
        scene(
          fx.spectatorBattle({
            past: [round({ moves, damage })],
            round: {
              no: 2,
              opensAt: new Date(T + 2000).toISOString(),
              deadlineAt: new Date(T + 10_000).toISOString(),
            },
          }),
        ),
      );
    for (const move of ["attack", "guard", "special"] as const) {
      const out = shown({ challenger: move, opponent: null }, { challenger: 0, opponent: 2 });
      expect(out).toContain(petBattleCopy.moves[move]);
      expect(out).toContain({ attack: "swords", guard: "shield", special: "bolt" }[move]);
      expect(out).toContain(copy.noChoice);
      expect(out).toContain(">-2<");
      expect(out).not.toContain(copy.noDamage);
    }
    const even = shown({ challenger: "guard", opponent: "guard" }, { challenger: 0, opponent: 0 });
    expect(even).toContain(copy.noDamage);
  });

  it("win, forfeit, draw and void", () => {
    expect(text(scene(finished("win", "challenger")))).toContain("Lan’s Black cat wins!");
    const forfeit = text(scene(finished("forfeit", "opponent")));
    expect(forfeit).toContain("Minh’s Shiba wins!");
    expect(forfeit).toContain("Lan forfeited.");
    expect(text(scene(finished("draw", null)))).toContain("It's a draw!");
    expect(text(scene(finished("void", null)))).toContain("Battle called off");
  });

  it("Vietnamese names are shown as they are", () => {
    const b = fx.spectatorBattle();
    const out = text(
      scene(
        finished("win", "challenger", {
          ...b,
          challenger: { ...b.challenger, name: "Nguyễn Thị Ánh" },
        }),
      ),
    );
    expect(out).toContain("Nguyễn Thị Ánh’s Black cat wins!");
  });

  it("no stake with FighterBattle input: board, state line and announcer", () => {
    const own = fx.fighterBattle({ stake: 737, pot: 1474, past: [round()] });
    const ended = finished("win", "challenger", { ...own, cookies: 737 });
    for (const s of [scene(own, 1), scene(ended)]) {
      expect(markup(s)).not.toMatch(/737|1474/);
    }
  });

  it("an opened announcement leaves the page when the match starts", () => {
    const open = scene({ ...fx.spectatorOpenFixture, stake: 737 });
    const said = { battleId: open.battleId, event: "opened" as const };
    expect(announcement(said, open)).toContain("737");
    const started = scene(fx.spectatorBattle(), 1);
    expect(announcement(said, started)).toBe("");
    expect(announcement({ ...said, event: "started" }, started)).toBe(
      "Pet battle started: Lan’s Black cat against Minh’s Shiba.",
    );
    const over = scene(finished("forfeit", "challenger"));
    expect(announcement({ ...said, event: "result" }, over)).toBe(
      "Lan’s Black cat wins! Minh forfeited.",
    );
  });

  it("the board is hidden from readers and takes no clicks; no animation class or style", () => {
    const board = renderToStaticMarkup(
      <ArenaBoard scene={scene(fx.spectatorBattle(), 1)} at={at} />,
    );
    expect(board).toMatch(/^<div aria-hidden="true"/);
    expect(board).toContain("pointer-events-none");
    expect(board).not.toMatch(/animat|transition/);
  });

  describe("a match that goes away and comes back says nothing again", () => {
    /** The live region's text after each scene, as `ArenaAnnouncer` steps through them. */
    const spoken = (scenes: (ArenaScene | null)[]) => {
      let memory: Parameters<typeof announceStep>[0] = null;
      return scenes.map((s) => {
        memory = announceStep(memory, s).memory;
        return announcement(memory.said, s);
      });
    };

    it.each([
      ["an open challenge", scene(fx.spectatorOpenFixture)],
      ["a running match", scene(fx.spectatorBattle(), 1)],
      ["a result", scene(finished("win", "challenger"))],
    ])("%s", (_, s) => {
      const [, first, gone, back, after] = spoken([null, s, null, s, s]);
      expect(first).not.toBe("");
      expect([gone, back, after]).toEqual(["", "", ""]);
    });

    it("the next event of that match is still said, and a round keeps the line", () => {
      const open = scene(fx.spectatorOpenFixture);
      const match = scene(fx.spectatorBattle(), 1);
      const later = scene(fx.spectatorBattle({ past: [round()] }), 1);
      const over = scene(finished("win", "challenger"));
      const out = spoken([null, open, null, match, later, null, later, over]);
      expect(out.map((line) => line.split(" ")[0])).toEqual([
        "",
        "Lan",
        "",
        "Pet",
        "Pet",
        "",
        "",
        "Lan’s",
      ]);
    });
  });

  it("the announcer is silent on the first render and for a fighter", () => {
    const first = renderToStaticMarkup(
      <ArenaAnnouncer scene={scene(fx.spectatorOpenFixture)} loaded />,
    );
    expect(first).toContain('role="status"');
    expect(first).toMatch(/><\/p>$/);
    const fighting = scene(fx.fighterBattle(), 1);
    expect(announcement({ battleId: fighting.battleId, event: "started" }, fighting)).toBe("");
  });
});
