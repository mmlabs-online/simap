import type { Direction } from "@/lib/sprites/types";
import { dirToward } from "@/lib/sprites/move-input";
import { isNearKiosk } from "./near";
import type {
  LotteryKioskDto,
  LotteryStateDto,
  MyResultDto,
  ResultDto,
  UnsettledDrawDto,
} from "./types";

export type PanelMode = "open" | "pending" | "closed";

/** `open`: tickets can be bought; `pending`: switched off but a draw is still to settle (OQ-263); `closed`: nothing pending. */
export function panelMode(s: LotteryStateDto): PanelMode {
  if (s.enabled && s.pointsOn && s.selling) return "open";
  return (s.closing ?? s.selling) ? "pending" : "closed";
}

/** The draw the panel leads with: the one in its closing minute, else the one on sale. */
export const headlineDraw = (s: LotteryStateDto): UnsettledDrawDto | null => s.closing ?? s.selling;

export type DrawPhase = "selling" | "salesClosed" | "drawing";

/** Selling before `salesCloseAt`, closed until `drawAt`, drawing after it or while a settle is running. */
export function drawPhase(
  d: Pick<UnsettledDrawDto, "salesCloseAt" | "drawAt">,
  serverMs: number,
  settling: boolean,
): DrawPhase {
  if (settling || serverMs >= Date.parse(d.drawAt)) return "drawing";
  return serverMs >= Date.parse(d.salesCloseAt) ? "salesClosed" : "selling";
}

export type Viewer = { checkedInRoomId: string | null; near: boolean; superAdmin: boolean };

export type BuyGateReason = "closed" | "no_kiosk" | "super_admin" | "check_in" | "walk";
export type BuyGate = { show: true } | { show: false; reason: BuyGateReason };

/** GAM-03 *Where* as a display hint; the server checks again on every buy. */
export function buyGate(s: LotteryStateDto, viewer: Viewer): BuyGate {
  if (panelMode(s) !== "open") return { show: false, reason: "closed" };
  if (s.kiosk === null || s.kioskClosed) return { show: false, reason: "no_kiosk" };
  if (viewer.superAdmin) return { show: false, reason: "super_admin" };
  if (viewer.checkedInRoomId !== s.kiosk.roomId) return { show: false, reason: "check_in" };
  if (!viewer.near) return { show: false, reason: "walk" };
  return { show: true };
}

/** OQ-275 on the own tile (rounded), the same rect as the server. */
export function nearKiosk(
  tile: { x: number; y: number } | null,
  kiosk: Pick<LotteryKioskDto, "tileX" | "tileY" | "w" | "h"> | null,
): boolean {
  if (tile === null || kiosk === null) return false;
  return isNearKiosk(
    { x: Math.round(tile.x), y: Math.round(tile.y) },
    { x: kiosk.tileX, y: kiosk.tileY, w: kiosk.w, h: kiosk.h },
  );
}

/** Near the kiosk, derived from the last reported own tile (BUG-035 A): nothing is reset, so a check-in keeps it. */
export function kioskNearFor(i: {
  steer: boolean;
  tileRoomId: string | null;
  roomId: string | null;
  tile: { x: number; y: number } | null;
  kiosk: Pick<LotteryKioskDto, "tileX" | "tileY" | "w" | "h"> | null;
}): boolean {
  return i.steer && i.roomId !== null && i.tileRoomId === i.roomId && nearKiosk(i.tile, i.kiosk);
}

/** The buying pose (BUG-035 B): the way to face the kiosk, only for an integer (resting) tile that is near; else null. */
export function kioskFaceDir(
  tile: { x: number; y: number } | null,
  kiosk: Pick<LotteryKioskDto, "tileX" | "tileY" | "w" | "h"> | null,
): Direction | null {
  if (tile === null || kiosk === null) return null;
  if (!Number.isInteger(tile.x) || !Number.isInteger(tile.y)) return null;
  if (!nearKiosk(tile, kiosk)) return null;
  return dirToward(tile, {
    x: Math.min(Math.max(tile.x, kiosk.tileX), kiosk.tileX + kiosk.w - 1),
    y: Math.min(Math.max(tile.y, kiosk.tileY), kiosk.tileY + kiosk.h - 1),
  });
}

export type TicketGroup = { kind: "closing" | "selling"; drawNo: number; numbers: string[] };

/** The caller's numbers per open draw (closing first); groups without tickets are dropped. */
export function myTicketGroups(s: LotteryStateDto): TicketGroup[] {
  const out: TicketGroup[] = [];
  for (const [kind, d] of [
    ["closing", s.closing],
    ["selling", s.selling],
  ] as const) {
    if (d && d.myTickets.length > 0) out.push({ kind, drawNo: d.drawNo, numbers: d.myTickets });
  }
  return out;
}

/** The newest result when it differs from the one in the previous state; null on the first state or when unchanged. */
export function newResult(prev: LotteryStateDto | null, next: LotteryStateDto): ResultDto | null {
  if (prev === null) return null;
  const latest = next.results[0];
  return latest && latest.id !== prev.results[0]?.id ? latest : null;
}

/** My Portal card (GAM-05): while SiLoteri is on, or while I still hold tickets in a pending draw. */
export const siLoteriCardVisible = (s: LotteryStateDto): boolean =>
  (s.enabled && s.pointsOn) || myTicketGroups(s).length > 0;

/** The first `limit` of my results, or all of them; `hiddenCount` is how many a "Show all" would reveal. */
export function splitMyResults(
  rows: readonly MyResultDto[],
  showAll: boolean,
  limit = 3,
): { shown: MyResultDto[]; hiddenCount: number } {
  const hiddenCount = Math.max(0, rows.length - limit);
  return { shown: showAll ? [...rows] : rows.slice(0, limit), hiddenCount };
}
