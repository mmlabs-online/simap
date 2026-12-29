import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { roundViewFor, type RoundRecord } from "@/lib/xidach/view";
import * as fx from "../xidach/xidach-fixtures";
import { XidachTableList } from "./XidachTableList";

const desktop = vi.hoisted(() => ({ on: true }));
vi.mock("../useIsDesktop", () => ({ useIsDesktop: () => desktop.on }));

const NOW = Date.parse(fx.FIXTURE_NOW);
const html = (record: RoundRecord | null, o: { enabled?: boolean; room?: string } = {}) =>
  renderToStaticMarkup(
    <XidachTableList
      roomId={o.room ?? "r"}
      snapshot={{
        roomId: "r",
        readNo: 1,
        clock: { serverMs: NOW, atPerf: performance.now() },
        state: {
          ...fx.roomStateFixture,
          enabled: o.enabled ?? true,
          round: record && roundViewFor("nobody", record, NOW),
        },
      }}
    />,
  );

describe("XidachTableList", () => {
  it("is a closed disclosure that says there is no round", () => {
    const out = html(null);
    const id = /aria-controls="([^"]+)"/.exec(out)![1];
    expect(out).toContain('aria-expanded="false"');
    expect(out).toContain(`id="${id}" hidden=""`);
    expect(out).toContain("No round");
  });

  it("is not there with the game off and no round, or for another room's read", () => {
    expect(html(null, { enabled: false })).toBe("");
    expect(html(fx.dealtFixture(), { room: "other" })).toBe("");
    // A round that still runs after the game was turned off is shown.
    expect(html(fx.dealtFixture(), { enabled: false })).toContain("Banker");
  });

  it("has counts and no card before the end", () => {
    const out = html(fx.dealtFixture({ players: 6 }));
    expect(out).toContain("2 cards");
    expect(out).not.toContain('role="img"');
    expect(out).toContain('aria-expanded="false"');
    expect(html(fx.recordFixture(fx.TWO_BETS))).not.toContain("0 cards");
  });

  it("opens at the reveal with seven labelled hands and no money", () => {
    const out = html(fx.dealtFixture({ status: "finished", players: 6 }));
    expect(out).toContain('aria-expanded="true"');
    expect(out.match(/<li /g)).toHaveLength(7);
    expect(out).toContain('aria-label="ace of spades"');
    expect(out).toContain('<span lang="vi">Ngũ linh</span>');
    for (const word of ["Won", "Lost", "Tie"]) expect(out).toContain(word);
    // The words on screen, without the markup and its class names.
    expect(out.replace(/<[^>]+>/g, " ")).not.toMatch(/\bbets?\b|\bbank\b|cookie/i);
  });
});
