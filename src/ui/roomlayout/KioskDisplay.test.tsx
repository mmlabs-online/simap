import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ResultDto } from "@/lib/lottery/types";
import { lotteryState, result } from "@/ui/gaming/lottery-fixtures";
import type { DrawList } from "@/lib/sprites/placement";
import { KioskDisplay, type KioskDisplayData } from "./KioskDisplay";

const SETTLED = Date.parse("2026-12-15T09:00:01Z");
const res = result({ id: "r12", drawNo: 12, number: "472", settledAt: "2026-12-15T09:00:01Z" });
const list = (kiosk: { x: number; y: number } | null, over: Partial<DrawList> = {}): DrawList => ({
  ops: [],
  bounds: { x: 0, y: 0, w: 320, h: 256 },
  seats: [],
  unknown: [],
  kiosk: kiosk ? { ...kiosk, w: 64, h: 32 } : null,
  ...over,
});
/** Data whose server clock reads `serverMs` right now. */
const data = (
  serverMs: number,
  o: {
    moment?: boolean;
    names?: string[] | null;
    count?: number;
    over?: Partial<ResultDto>;
  } = {},
): KioskDisplayData => ({
  state: lotteryState({
    results: [
      {
        ...res,
        winners: o.names === undefined ? null : o.names,
        winningTicketCount: o.count ?? 1,
        ...o.over,
      },
    ],
  }),
  clock: { serverMs, atPerf: performance.now() },
  moment: o.moment
    ? {
        result: {
          ...res,
          winners: o.names ?? null,
          winningTicketCount: o.count ?? 1,
          ...o.over,
        },
        t0: SETTLED,
      }
    : null,
});
const html = (d: KioskDisplayData, zoom: 1 | 2 = 1, reduced = false, l = list({ x: 96, y: 96 })) =>
  renderToStaticMarkup(<KioskDisplay list={l} zoom={zoom} reduced={reduced} data={d} />);

describe("KioskDisplay", () => {
  it("renders nothing without list.kiosk; the layer is aria-hidden and pointer-events-none", () => {
    expect(html(data(SETTLED), 1, false, list(null))).toBe("");
    const h = html(data(SETTLED));
    expect(h).toContain('aria-hidden="true"');
    expect(h).toContain("pointer-events-none");
    expect(h).toContain("data-kiosk-face");
  });

  it("places the face canvas at the face rect for zoom 1 and 2", () => {
    // art top = 96 - 16 = 80
    expect(html(data(SETTLED), 1)).toContain("left:96px;top:80px;width:64px;height:36px");
    expect(html(data(SETTLED), 2)).toContain("left:192px;top:160px;width:128px;height:72px");
  });

  it("roll phase: the board (36 x 20) is centred on the 64 px art, and no bubble", () => {
    const h = html(data(SETTLED + 1000, { moment: true }));
    // x = 96 + (64 - 36) / 2, y = 80 - 2 - 20
    expect(h).toContain("left:110px;top:58px;width:36px;height:20px");
    expect(h).toContain("data-kiosk-board");
    expect(h).not.toContain("data-kiosk-bubble");
  });

  it("bubble phase: Draw #12: 4 7 2, with the winner count or the names", () => {
    const at = SETTLED + 5000;
    expect(html(data(at, { moment: true, count: 0 }))).toContain("Draw #12: 4 7 2<");
    const hidden = html(data(at, { moment: true, count: 1 }));
    expect(hidden).toContain("Draw #12: 4 7 2 · 1 winner");
    expect(hidden).not.toContain("data-kiosk-board");
    expect(html(data(at, { moment: true, count: 2 }))).toContain("2 winners");
    expect(html(data(at, { moment: true, names: ["An", "Bình"], count: 2 }))).toContain(
      "Draw #12: 4 7 2 · An, Bình",
    );
  });

  it("any_order bubble: 'Draw #12: 4 7 2 · Any order wins · 8 tickets matched 2 digits'; exact unchanged", () => {
    const at = SETTLED + 5000;
    const any = { matchRule: "any_order" as const, twoDigitPrize: 100, twoDigitTicketCount: 8 };
    expect(html(data(at, { moment: true, count: 0, over: any }))).toContain(
      "Draw #12: 4 7 2 · Any order wins · 8 tickets matched 2 digits<",
    );
    expect(html(data(at, { moment: true, count: 0, over: { matchRule: "exact" } }))).toContain(
      "Draw #12: 4 7 2<",
    );
  });

  it("no moment: neither board nor bubble", () => {
    const h = html(data(SETTLED + 1000));
    expect(h).not.toContain("data-kiosk-board");
    expect(h).not.toContain("data-kiosk-bubble");
  });

  it("reduced in the roll phase: no board, the bubble at once", () => {
    const h = html(data(SETTLED + 1000, { moment: true }), 1, true);
    expect(h).not.toContain("data-kiosk-board");
    expect(h).toContain("data-kiosk-bubble");
  });

  it("a kiosk on the top row keeps the board and bubble top at 0 or more", () => {
    const l = list({ x: 96, y: 0 });
    expect(html(data(SETTLED + 1000, { moment: true }), 1, false, l)).toMatch(
      /data-kiosk-board[^>]*top:0[;p]/,
    );
    const bubble = html(data(SETTLED + 5000, { moment: true }), 1, false, l);
    expect(bubble).toMatch(/data-kiosk-bubble[^>]*top:0[;p]/);
  });
});
