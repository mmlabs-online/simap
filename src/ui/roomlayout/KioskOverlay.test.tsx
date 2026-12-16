import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DrawList } from "@/lib/sprites/placement";
import { lotteryCopy } from "../copy/lottery";
import { KioskOverlay } from "./KioskOverlay";

const list = {
  ops: [],
  bounds: { x: 0, y: 0, w: 192, h: 128 },
  seats: [],
  unknown: [],
  kiosk: { x: 48, y: 32, w: 16, h: 16 },
} satisfies DrawList;

describe("KioskOverlay", () => {
  it("positions over list.kiosk, is a labelled button with a popup hint", () => {
    const html = renderToStaticMarkup(<KioskOverlay list={list} zoom={2} onOpen={() => {}} />);
    expect(html).toContain('type="button"');
    expect(html).toContain("data-map-kiosk");
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(`aria-label="${lotteryCopy.kiosk.label}"`);
    expect(html).toContain("left:96px");
    expect(html).toContain("top:64px");
  });

  it("click calls onOpen (Enter and Space activate a native button as a click); no kiosk renders nothing", () => {
    const onOpen = vi.fn();
    const el = KioskOverlay({ list, zoom: 2, onOpen }) as { props: { onClick: () => void } };
    el.props.onClick();
    expect(onOpen).toHaveBeenCalledTimes(1);
    const { kiosk: _omit, ...none } = list;
    void _omit;
    expect(KioskOverlay({ list: none, zoom: 2, onOpen })).toBeNull();
    expect(KioskOverlay({ list: { ...list, kiosk: null }, zoom: 2, onOpen })).toBeNull();
  });
});
