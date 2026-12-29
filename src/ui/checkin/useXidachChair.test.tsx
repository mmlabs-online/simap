import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { XIDACH_LARGE_KEY, XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import { positionAnswers } from "./position-answers";
import { useXidachChair, type XidachChair } from "./useXidachChair";

const table = { key: XIDACH_LARGE_KEY, tileX: 1, tileY: 0 };
const chair = { roomId: "r1", index: 1 };
const tile = { x: 2, y: 0 };

/** The hook as one render gives it: the node tests run no effects. */
function setup(over: Partial<Parameters<typeof useXidachChair>[0]> = {}) {
  const handle = { toChair: vi.fn(), displaced: vi.fn(), chairRefused: vi.fn() };
  let out!: XidachChair;
  const Probe = () => {
    out = useXidachChair({
      map: { current: handle as unknown as MoveHandle },
      roomId: "r1",
      steer: true,
      table,
      chair,
      sheetOpen: false,
      ...over,
    });
    return null;
  };
  renderToStaticMarkup(<Probe />);
  return { hook: out, handle };
}

describe("useXidachChair (GAM-16)", () => {
  it("an accepted open or bet walks to the chair in the shown room of a tab that steers", () => {
    const s = setup();
    s.hook.accepted(chair);
    expect(s.handle.toChair).toHaveBeenCalledExactlyOnceWith(tile);
  });

  it.each([
    ["another room is shown", { roomId: "r2" }],
    ["not checked in here", { steer: false }],
    ["the old table", { table: { ...table, key: XIDACH_TABLE_KEY } }],
  ])("%s: no walk", (_name, over) => {
    const s = setup(over);
    s.hook.accepted(chair);
    expect(s.handle.toChair).not.toHaveBeenCalled();
    expect(s.hook.move.ownChair).toBeNull();
  });

  it("an open sheet takes the arrival; with it closed the map announces", () => {
    expect(setup({ sheetOpen: true }).hook.move.onChairArrival()).toBe(true);
    expect(setup().hook.move.onChairArrival()).toBe(false);
  });

  it("a refused chair write reaches the map once, unless something newer superseded it", () => {
    const s = setup();
    const answers = positionAnswers({ map: () => s.handle as never, battle: () => null });
    const w = { kind: "move" as const, ...tile, sit: true };
    answers.onRefused("not_your_chair", w, true);
    expect(s.handle.chairRefused).not.toHaveBeenCalled();
    answers.onRefused("not_your_chair", w, false);
    expect(s.handle.chairRefused).toHaveBeenCalledExactlyOnceWith(tile);
  });

  it("says a newer player has the chair, not for a walk from another tab", () => {
    const ack = { kind: "move" as const, ...tile, sit: true };
    const entry = { kind: "reset" as const };
    const holder = { memberId: "new", ...tile, sit: true };
    const s = setup();
    s.hook.adopted({ ack, entry, positions: [], ownMemberId: "me" });
    expect(s.handle.displaced).not.toHaveBeenCalled();
    s.hook.adopted({ ack, entry, positions: [holder], ownMemberId: "me" });
    // The adopted entry is what the tab has from then on.
    s.hook.adopted({ ack: entry, entry, positions: [holder], ownMemberId: "me" });
    expect(s.handle.displaced).toHaveBeenCalledOnce();
  });
});
