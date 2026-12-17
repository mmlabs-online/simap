import { describe, expect, it } from "vitest";
import {
  buyGate,
  drawPhase,
  headlineDraw,
  kioskFaceDir,
  kioskNearFor,
  myTicketGroups,
  newResult,
  nearKiosk,
  panelMode,
  siLoteriCardVisible,
  splitMyResults,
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

const lotteryStateFor = (over: Partial<LotteryStateDto>): LotteryStateDto => ({
  serverNow: "2026-12-15T08:00:00Z",
  orgId: "org-1",
  enabled: true,
  pointsOn: true,
  settings: {
    intervalHours: 4,
    intervalMinutes: 240,
    ticketPrice: 5,
    showWinnerNames: false,
    twoDigitPrize: 100,
  },
  maxTicketsPerMember: 500,
  kiosk: null,
  kioskClosed: false,
  selling: draw(),
  closing: null,
  results: [],
  myResults: [],
  settling: false,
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
  settings: {
    intervalHours: 4,
    intervalMinutes: 240,
    ticketPrice: 5,
    showWinnerNames: false,
    twoDigitPrize: 100,
  },
  maxTicketsPerMember: 500,
  kiosk: { roomId: "r1", roomCode: "R1", roomName: "Room", tileX: 5, tileY: 5, w: 2, h: 1 },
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
    const k = { tileX: 5, tileY: 5, w: 1, h: 1 };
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

  it("nearKiosk with a 2 x 1 kiosk: measured to the nearest of its tiles (SIM-224)", () => {
    const k = { tileX: 5, tileY: 5, w: 2, h: 1 };
    expect(nearKiosk({ x: 8, y: 5 }, k)).toBe(true);
    expect(nearKiosk({ x: 3, y: 5 }, k)).toBe(true);
    expect(nearKiosk({ x: 9, y: 5 }, k)).toBe(false);
    expect(nearKiosk({ x: 2, y: 5 }, k)).toBe(false);
    expect(nearKiosk({ x: 6, y: 7 }, k)).toBe(true);
    expect(nearKiosk({ x: 6, y: 8 }, k)).toBe(false);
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

describe("siLoteriCardVisible", () => {
  const st = (o: Partial<LotteryStateDto>) => lotteryStateFor(o);
  it("is true while on", () => expect(siLoteriCardVisible(st({}))).toBe(true));
  it("is false when off with no tickets", () => {
    expect(siLoteriCardVisible(st({ enabled: false }))).toBe(false);
    expect(siLoteriCardVisible(st({ pointsOn: false }))).toBe(false);
  });
  it("is true when off with tickets in a pending draw", () => {
    const mine = draw({ myTickets: ["007"] });
    expect(siLoteriCardVisible(st({ enabled: false, selling: mine }))).toBe(true);
    expect(siLoteriCardVisible(st({ enabled: false, selling: null, closing: mine }))).toBe(true);
    expect(siLoteriCardVisible(st({ pointsOn: false, selling: mine }))).toBe(true);
  });
});

describe("splitMyResults", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      drawId: `d${i}`,
      drawNo: i,
      drawAt: "2026-12-15T05:00:00Z",
      number: "007",
      myTickets: [],
      prize: 0,
    }));
  it("keeps up to 3 rows", () => {
    expect(splitMyResults(rows(0), false)).toEqual({ shown: [], hiddenCount: 0 });
    expect(splitMyResults(rows(3), false).hiddenCount).toBe(0);
  });
  it("hides the rest until showAll", () => {
    expect(splitMyResults(rows(4), false)).toMatchObject({ hiddenCount: 1 });
    expect(splitMyResults(rows(4), false).shown).toHaveLength(3);
    expect(splitMyResults(rows(4), true).shown).toHaveLength(4);
    expect(splitMyResults(rows(4), true).hiddenCount).toBe(1);
  });
});

describe("kioskNearFor (BUG-035 A)", () => {
  const kiosk = { tileX: 5, tileY: 5, w: 1, h: 1 };
  const base = { steer: true, tileRoomId: "r1", roomId: "r1", tile: { x: 6, y: 5 }, kiosk };
  it("near right after check-in, no later tile report", () => {
    // steer was false when the tile was reported, then flips true on check-in: still near, no new report needed.
    expect(kioskNearFor({ ...base, steer: false })).toBe(false);
    expect(kioskNearFor(base)).toBe(true);
    expect(kioskNearFor(base)).toBe(true);
  });
  it("false when not steering, tile from another room, no kiosk, or far tile", () => {
    expect(kioskNearFor({ ...base, steer: false })).toBe(false);
    expect(kioskNearFor({ ...base, tileRoomId: "r0" })).toBe(false);
    expect(kioskNearFor({ ...base, tile: null })).toBe(false);
    expect(kioskNearFor({ ...base, kiosk: null })).toBe(false);
    expect(kioskNearFor({ ...base, tile: { x: 7, y: 5 } })).toBe(true);
    expect(kioskNearFor({ ...base, tile: { x: 8, y: 5 } })).toBe(false);
  });
  it("uses the whole 2 x 1 footprint", () => {
    const wide = { ...base, kiosk: { tileX: 5, tileY: 5, w: 2, h: 1 } };
    expect(kioskNearFor({ ...wide, tile: { x: 8, y: 5 } })).toBe(true);
    expect(kioskNearFor({ ...wide, tile: { x: 9, y: 5 } })).toBe(false);
  });
});

describe("kioskFaceDir (BUG-035 B)", () => {
  const kiosk = { tileX: 5, tileY: 5, w: 1, h: 1 };
  it("null for a fractional (mid-walk) tile, direction for the integer rest tile", () => {
    expect(kioskFaceDir({ x: 6.5, y: 5 }, kiosk)).toBeNull();
    expect(kioskFaceDir({ x: 6, y: 4.25 }, kiosk)).toBeNull();
    expect(kioskFaceDir({ x: 6, y: 5 }, kiosk)).toBe("w");
  });
  it("null when not near or without a tile or kiosk", () => {
    expect(kioskFaceDir({ x: 9, y: 5 }, kiosk)).toBeNull();
    expect(kioskFaceDir(null, kiosk)).toBeNull();
    expect(kioskFaceDir({ x: 6, y: 5 }, null)).toBeNull();
  });
  it("direction per side (n/s/e/w) and diagonal tie", () => {
    expect(kioskFaceDir({ x: 4, y: 5 }, kiosk)).toBe("e");
    expect(kioskFaceDir({ x: 6, y: 5 }, kiosk)).toBe("w");
    expect(kioskFaceDir({ x: 5, y: 4 }, kiosk)).toBe("s");
    expect(kioskFaceDir({ x: 5, y: 6 }, kiosk)).toBe("n");
    expect(kioskFaceDir({ x: 6, y: 6 }, kiosk)).toBe("n");
  });
  it("faces the nearest tile of a 2 x 1 kiosk", () => {
    const wide = { tileX: 5, tileY: 5, w: 2, h: 1 };
    expect(kioskFaceDir({ x: 6, y: 6 }, wide)).toBe("n");
    expect(kioskFaceDir({ x: 8, y: 5 }, wide)).toBe("w");
    expect(kioskFaceDir({ x: 3, y: 5 }, wide)).toBe("e");
  });
});
