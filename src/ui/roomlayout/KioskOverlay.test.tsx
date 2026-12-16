import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DrawList } from "@/lib/sprites/placement";
import { lotteryCopy } from "../copy/lottery";
import { KioskBuyButton, KioskOverlay } from "./KioskOverlay";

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
    const el = KioskOverlay({ list, zoom: 2, onOpen }) as {
      props: { children: ({ props: { onClick: () => void } } | false)[] };
    };
    (el.props.children[0] as { props: { onClick: () => void } }).props.onClick();
    expect(onOpen).toHaveBeenCalledTimes(1);
    const { kiosk: _omit, ...none } = list;
    void _omit;
    expect(KioskOverlay({ list: none, zoom: 2, onOpen })).toBeNull();
    expect(KioskOverlay({ list: { ...list, kiosk: null }, zoom: 2, onOpen })).toBeNull();
  });

  it("Buy button only with `buy`; labelled, aria-haspopup dialog, data-map-kiosk-buy", () => {
    const without = renderToStaticMarkup(<KioskOverlay list={list} zoom={2} onOpen={() => {}} />);
    expect(without).not.toContain("data-map-kiosk-buy");
    const html = renderToStaticMarkup(
      <KioskOverlay
        list={list}
        zoom={2}
        onOpen={() => {}}
        buy={{ onBuy: () => {}, lifted: false }}
      />,
    );
    expect(html).toContain("data-map-kiosk-buy");
    expect(html).toContain(`aria-label="${lotteryCopy.kiosk.buyLabel}"`);
    expect(html.split('aria-haspopup="dialog"').length - 1).toBe(2);
    expect(html).toContain(`>${lotteryCopy.kiosk.buy}<`);
  });

  it("Buy button calls onBuy, never onOpen", () => {
    const onOpen = vi.fn();
    const onBuy = vi.fn();
    const el = KioskBuyButton({ list, zoom: 2, buy: { onBuy, lifted: false } }) as {
      props: { onClick: () => void };
    };
    el.props.onClick();
    expect(onBuy).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("Buy button follows the kiosk button in DOM order", () => {
    const html = renderToStaticMarkup(
      <KioskOverlay
        list={list}
        zoom={2}
        onOpen={() => {}}
        buy={{ onBuy: () => {}, lifted: false }}
      />,
    );
    expect(html.indexOf("data-map-kiosk=")).toBeLessThan(html.indexOf("data-map-kiosk-buy"));
  });

  it("a lifted Buy button sits higher than a resting one", () => {
    const top = (lifted: boolean) => {
      const html = renderToStaticMarkup(
        <KioskBuyButton list={list} zoom={4} buy={{ onBuy: () => {}, lifted }} />,
      );
      return Number(/top:(\d+)/.exec(html)![1]);
    };
    expect(top(true)).toBeLessThan(top(false));
  });
});
