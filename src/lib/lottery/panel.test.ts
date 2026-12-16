import { describe, expect, it } from "vitest";
import {
  buyGate,
  drawPhase,
  headlineDraw,
  myTicketGroups,
  newResult,
  nearKiosk,
  panelMode,
} from "./panel";
import type { LotteryStateDto, ResultDto, UnsettledDrawDto } from "./types";

const draw = (over: Partial<UnsettledDrawDto> = {}): UnsettledDrawDto => ({
  id: "d1",
  drawNo: 12,
  openedAt: "2026-12-15T05:00:00Z",
  salesCloseAt: "2026-12-15T08:59:00Z",
  drawAt: "2026-12-15T09:00:00Z",
  ticketPrice: 5,
  jackpot: 100,
  jackpotPending: false,
  commitment: "a".repeat(64),
  myTickets: [],
  myRemaining: 500,
  ...over,
});

const result = (id: string): ResultDto => ({
  id,
  drawNo: 11,
  drawAt: "2026-12-15T05:00:00Z",
  settledAt: "2026-12-15T05:00:01Z",
  number: "472",
  salt: "s",
  commitment: "b".repeat(64),
  jackpot: 100,
  winningTicketCount: 1,
  prizePerTicket: 100,
  remainder: 0,
  winners: null,
});

const state = (over: Partial<LotteryStateDto> = {}): LotteryStateDto => ({
  serverNow: "2026-12-15T08:00:00Z",
  orgId: "org",
  enabled: true,
  pointsOn: true,
  settings: { intervalHours: 4, ticketPrice: 5, showWinnerNames: false },
  maxTicketsPerMember: 500,
  kiosk: { roomId: "r1", roomCode: "R1", roomName: "Room", tileX: 5, tileY: 5 },
  kioskClosed: false,
  selling: draw(),
  closing: null,
  results: [],
  myResults: [],
  settling: false,
  ...over,
});

const viewer = { checkedInRoomId: "r1", near: true, superAdmin: false };

describe("panel", () => {
  it("panelMode: open / pending (off with a closing or selling draw) / closed (off, nothing pending) / points off counts as off", () => {
    expect(panelMode(state())).toBe("open");
    expect(panelMode(state({ enabled: false }))).toBe("pending");
    expect(panelMode(state({ enabled: false, selling: null, closing: draw() }))).toBe("pending");
    expect(panelMode(state({ enabled: false, selling: null }))).toBe("closed");
    expect(panelMode(state({ pointsOn: false }))).toBe("pending");
    expect(panelMode(state({ selling: null }))).toBe("closed");
  });

  it("headlineDraw prefers closing over selling", () => {
    const closing = draw({ id: "c" });
    expect(headlineDraw(state({ closing }))?.id).toBe("c");
    expect(headlineDraw(state())?.id).toBe("d1");
    expect(headlineDraw(state({ selling: null }))).toBeNull();
  });

  it("drawPhase: selling before salesCloseAt, salesClosed until drawAt, drawing after drawAt or while settling", () => {
    const d = draw();
    const close = Date.parse(d.salesCloseAt);
    const at = Date.parse(d.drawAt);
    expect(drawPhase(d, close - 1, false)).toBe("selling");
    expect(drawPhase(d, close, false)).toBe("salesClosed");
    expect(drawPhase(d, at - 1, false)).toBe("salesClosed");
    expect(drawPhase(d, at, false)).toBe("drawing");
    expect(drawPhase(d, close - 1, true)).toBe("drawing");
  });

  it("buyGate: every reason in order and the show case", () => {
    expect(buyGate(state(), viewer)).toEqual({ show: true });
    expect(buyGate(state({ enabled: false }), viewer)).toEqual({ show: false, reason: "closed" });
    expect(buyGate(state({ kiosk: null }), viewer)).toEqual({ show: false, reason: "no_kiosk" });
    expect(buyGate(state({ kioskClosed: true }), viewer)).toEqual({
      show: false,
      reason: "no_kiosk",
    });
    expect(buyGate(state(), { ...viewer, superAdmin: true })).toEqual({
      show: false,
      reason: "super_admin",
    });
    expect(buyGate(state(), { ...viewer, checkedInRoomId: "r2" })).toEqual({
      show: false,
      reason: "check_in",
    });
    expect(buyGate(state(), { ...viewer, checkedInRoomId: null })).toEqual({
      show: false,
      reason: "check_in",
    });
    expect(buyGate(state(), { ...viewer, near: false })).toEqual({ show: false, reason: "walk" });
  });

  it("nearKiosk: 2 tiles in, 3 out (both axes), diagonal 2/2 in, null tile or kiosk out, fractional tile rounded", () => {
    const k = { tileX: 5, tileY: 5 };
    expect(nearKiosk({ x: 7, y: 5 }, k)).toBe(true);
    expect(nearKiosk({ x: 8, y: 5 }, k)).toBe(false);
    expect(nearKiosk({ x: 5, y: 8 }, k)).toBe(false);
    expect(nearKiosk({ x: 3, y: 3 }, k)).toBe(true);
    expect(nearKiosk({ x: 7, y: 7 }, k)).toBe(true);
    expect(nearKiosk(null, k)).toBe(false);
    expect(nearKiosk({ x: 5, y: 5 }, null)).toBe(false);
    expect(nearKiosk({ x: 7.4, y: 5 }, k)).toBe(true);
    expect(nearKiosk({ x: 7.6, y: 5 }, k)).toBe(false);
  });

  it("myTicketGroups: closing and selling groups, empty groups dropped", () => {
    const s = state({
      closing: draw({ drawNo: 11, myTickets: ["001"] }),
      selling: draw({ drawNo: 12, myTickets: ["472", "500"] }),
    });
    expect(myTicketGroups(s)).toEqual([
      { kind: "closing", drawNo: 11, numbers: ["001"] },
      { kind: "selling", drawNo: 12, numbers: ["472", "500"] },
    ]);
    expect(myTicketGroups(state())).toEqual([]);
  });

  it("newResult: null on first state, the new results[0] when its id changes, null when unchanged", () => {
    const a = state({ results: [result("r1")] });
    const b = state({ results: [result("r2"), result("r1")] });
    expect(newResult(null, a)).toBeNull();
    expect(newResult(a, b)?.id).toBe("r2");
    expect(newResult(b, b)).toBeNull();
    expect(newResult(state(), a)?.id).toBe("r1");
    expect(newResult(a, state())).toBeNull();
  });
});
