import { renderToStaticMarkup } from "react-dom/server";
import { useRef } from "react";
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

/**
 * The hook after these acts, one per render: the server renderer runs a render again when it sets its own state.
 */
function acted(...acts: ((h: XidachChair) => void)[]) {
  return actedWith({}, ...acts);
}

function actedWith(
  over: Partial<Parameters<typeof useXidachChair>[0]>,
  ...acts: ((h: XidachChair) => void)[]
) {
  let out!: XidachChair;
  const Probe = () => {
    const next = useRef(0);
    out = useXidachChair({
      map: { current: null },
      roomId: "r1",
      steer: true,
      table,
      chair,
      sheetOpen: false,
      ...over,
    });
    const act = acts[next.current];
    if (act) {
      next.current += 1;
      act(out);
    }
    return null;
  };
  renderToStaticMarkup(<Probe />);
  return out;
}

const write = { kind: "move" as const, ...tile, sit: true };

describe("useXidachChair (GAM-16)", () => {
  it("offers Back to my chair after a lost write of the own chair, until a write gets through", () => {
    const lost = (h: XidachChair) => h.refused("unavailable", write);
    expect(acted().showBack).toBe(false);
    expect(acted(lost).showBack).toBe(true);
    expect(acted((h) => h.refused("unavailable", { ...write, x: 9 })).showBack).toBe(false);
    expect(acted(lost, (h) => h.written()).showBack).toBe(false);
  });

  it("hears of a refused write unless something newer superseded it", () => {
    const heard = { refused: vi.fn(), written: vi.fn() };
    const answers = positionAnswers({ map: () => null, battle: () => null, chair: () => heard });
    answers.onRefused("unavailable", write, true);
    expect(heard.refused).not.toHaveBeenCalled();
    answers.onRefused("unavailable", write, false);
    expect(heard.refused).toHaveBeenCalledExactlyOnceWith("unavailable", write);
  });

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

  it("clears the arrival line when the member leaves the chair, so a second arrival is heard", () => {
    const arrive = (h: XidachChair) => void h.move.onChairArrival();
    const leave = (h: XidachChair) => h.move.onChairAway(true);
    const walkBack = (h: XidachChair) => h.move.onChairAway(false);
    expect(actedWith({ sheetOpen: true }, arrive).arrival).not.toBe("");
    expect(actedWith({ sheetOpen: true }, arrive, walkBack).arrival).not.toBe("");
    expect(actedWith({ sheetOpen: true }, arrive, leave).arrival).toBe("");
    expect(actedWith({ sheetOpen: true }, arrive, leave, arrive).arrival).not.toBe("");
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
