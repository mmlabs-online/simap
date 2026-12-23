import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DrawList } from "@/lib/sprites/placement";
import { petBattleCopy } from "../copy/pet-battle";
import { ArenaOverlay } from "./ArenaOverlay";

const list = {
  ops: [],
  bounds: { x: 0, y: 0, w: 320, h: 192 },
  seats: [],
  unknown: [],
  arena: { x: 96, y: 96, w: 96, h: 64 },
} satisfies DrawList;

describe("ArenaOverlay", () => {
  it.each(["battle", "accept"] as const)(
    "%s: labelled, hints a dialog and is a 44 px target",
    (b) => {
      const html = renderToStaticMarkup(
        <ArenaOverlay list={list} zoom={1} button={b} onPress={() => {}} />,
      );
      expect(html).toContain("data-map-arena");
      expect(html).toContain(`aria-label="${petBattleCopy.map[b].label}"`);
      expect(html).toContain(`>${petBattleCopy.map[b].text}<`);
      expect(html).toContain('aria-haspopup="dialog"');
      expect(html).toContain("min-h-control");
      // Centred, above the 16 px headroom of the art.
      expect(html).toContain("left:108px");
      expect(html).toContain("top:32px");
    },
  );

  it("go shows Accept with the walking label", () => {
    const html = renderToStaticMarkup(
      <ArenaOverlay list={list} zoom={1} button="go" onPress={() => {}} />,
    );
    expect(html).toContain(`>${petBattleCopy.map.accept.text}<`);
    expect(html).toContain('aria-label="Accept: walk to the pet arena"');
  });

  it("lift raises the button", () => {
    const html = renderToStaticMarkup(
      <ArenaOverlay list={list} zoom={1} button="battle" onPress={() => {}} lift={10} />,
    );
    expect(html).toContain("top:22px");
  });

  it("click calls onPress", () => {
    const onPress = vi.fn();
    const el = ArenaOverlay({ list, zoom: 1, button: "battle", onPress }) as {
      props: { onClick: () => void };
    };
    el.props.onClick();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("nothing without an arena or without a button", () => {
    const props = { zoom: 1 as const, onPress: () => {} };
    expect(ArenaOverlay({ ...props, list: { ...list, arena: null }, button: "battle" })).toBeNull();
    expect(ArenaOverlay({ ...props, list, button: null })).toBeNull();
  });
});
