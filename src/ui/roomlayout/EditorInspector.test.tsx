import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { draftFromLayout } from "@/lib/layout-editor/draft";
import { toShapeRef } from "@/lib/layout-editor/seat-sets";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import { EditorInspector } from "./EditorInspector";

const A = "00000000-0000-4000-8000-00000000000a";
const noop = () => {};
const mk = (id: string, mode: SeatSetDto["mode"], over: Partial<SeatSetDto> = {}): SeatSetDto => ({
  id,
  name: id,
  mode,
  deskKey: mode === "chair" ? null : "desk.single",
  chairKey: mode === "desk" ? null : "chair.office",
  hidden: false,
  isDefault: false,
  ...over,
});
const STD = mk("std", "desk_chair", { name: "Standard", isDefault: true });
const STAND = mk("stand", "desk", { name: "Bàn đứng" });
const HIDDEN = mk("hidden", "chair", { name: "Ghế cũ", hidden: true });

const draft = draftFromLayout(
  {
    w: 12,
    h: 8,
    floors: [],
    seats: [{ id: A, code: "R-1", sprite: "desk.single", x: 4, y: 3, rotation: 0 }],
    fixtures: [{ id: "", sprite: "cabinet.filing", x: 0, y: 3, rotation: 0 }],
  },
  [],
  { [A]: toShapeRef(STD)! },
);

const html = (
  selection: string[],
  seatSets: SeatSetDto[],
  over: Partial<Parameters<typeof EditorInspector>[0]> = {},
  d = draft,
) =>
  renderToStaticMarkup(
    <EditorInspector
      draft={d}
      selection={selection}
      disabled={false}
      tool={null}
      resizeRefused={false}
      onArmTray={noop}
      onResize={noop}
      onSelect={noop}
      onMove={noop}
      onRotate={noop}
      seatSets={seatSets}
      onSwitchSet={noop}
      onDelete={noop}
      {...over}
    />,
  );

describe("EditorInspector seat set select (SIM-112)", () => {
  it("one selected seat shows the Seat set select with the current set first (marked current) and the other visible sets", () => {
    const out = html([`s:${A}`], [STD, STAND, mk("c", "chair", { name: "Ghế" })]);
    expect(out).toContain('for="editor-seat-set"');
    const options = [...out.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
    expect(options).toEqual([
      "Standard, desk and chair (current)",
      "Bàn đứng, desk only",
      "Ghế, chair only",
    ]);
    expect(out).toContain("The seat keeps its code, occupant and devices.");
  });

  it("a seat of a hidden set shows it as current; it is never offered as a target", () => {
    const d = draftFromLayout(
      {
        w: 12,
        h: 8,
        floors: [],
        seats: [{ id: A, code: "R-1", sprite: "chair.office", x: 4, y: 3, rotation: 0 }],
        fixtures: [],
      },
      [],
      { [A]: toShapeRef(HIDDEN)! },
    );
    const out = html([`s:${A}`], [STD, STAND, HIDDEN], {}, d);
    const options = [...out.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
    expect(options).toEqual([
      "Ghế cũ, chair only (current)",
      "Standard, desk and chair",
      "Bàn đứng, desk only",
    ]);
  });

  it("no select for a fixture, for several items, or when no other visible set exists; disabled when disabled", () => {
    const sets = [STD, STAND];
    expect(html(["f:0"], sets)).not.toContain("editor-seat-set");
    expect(html([`s:${A}`, "f:0"], sets)).not.toContain("editor-seat-set");
    expect(html([], sets)).not.toContain("editor-seat-set");
    expect(html([`s:${A}`], [STD])).not.toContain("editor-seat-set");
    expect(html([`s:${A}`], [STD, HIDDEN])).not.toContain("editor-seat-set");
    expect(html([`s:${A}`], [])).not.toContain("editor-seat-set");
    expect(html([`s:${A}`], sets, { disabled: true })).toMatch(/<select[^>]*disabled=""/);
    expect(html([`s:${A}`], sets)).not.toMatch(/<select[^>]*disabled/);
  });
});
