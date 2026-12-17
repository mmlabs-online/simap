"use client";

import { useEffect, useState } from "react";
import type { ServerClock } from "@/lib/lottery/clock";
import type { MatchRule } from "@/lib/lottery/types";
import type { DrawList } from "@/lib/sprites/placement";
import { KioskDisplay, type KioskDisplayData } from "@/ui/roomlayout/KioskDisplay";
import { draw, lotteryState, result } from "@/ui/gaming/lottery-fixtures";

const BASE = Date.parse("2026-12-17T09:00:00Z");
const LIST: DrawList = {
  ops: [],
  bounds: { x: 0, y: 0, w: 192, h: 160 },
  seats: [],
  unknown: [],
  kiosk: { x: 64, y: 96, w: 64, h: 32 },
};

type Props = {
  interval: number;
  left: number;
  moment: number | null;
  reduced: boolean;
  rule: MatchRule;
  two: number;
};

/** The kiosk overlay on a plain backdrop: the server clock reads `BASE` (+ `moment` s) when the page mounts. */
export function KioskDemo({ interval, left, moment, reduced, rule, two }: Props) {
  const [clock, setClock] = useState<ServerClock | null>(null);
  useEffect(() => {
    setClock({ serverMs: BASE + (moment ?? 0) * 1000, atPerf: performance.now() });
  }, [moment]);
  if (!clock) return null;

  const drawAt = new Date(clock.serverMs + left * 1000).toISOString();
  const res = result({
    id: "r12",
    drawNo: 12,
    number: "472",
    settledAt: new Date(BASE).toISOString(),
    matchRule: rule,
    twoDigitPrize: rule === "any_order" ? 100 : 0,
    twoDigitTicketCount: rule === "any_order" ? two : 0,
  });
  const state = lotteryState({
    settings: { ...lotteryState().settings, intervalMinutes: interval, intervalHours: 0 },
    selling: draw({ drawAt, jackpot: 1250 }),
    results: moment === null ? [] : [res],
  });
  const data: KioskDisplayData = {
    state,
    clock,
    moment: moment === null ? null : { result: res, t0: BASE },
  };
  const zoom = 3;
  return (
    <main className="p-6">
      <div
        className="relative bg-slate-200"
        style={{ width: LIST.bounds.w * zoom, height: LIST.bounds.h * zoom }}
      >
        <div
          className="absolute bg-slate-600"
          style={{ left: 64 * zoom, top: 80 * zoom, width: 64 * zoom, height: 48 * zoom }}
        />
        <KioskDisplay list={LIST} zoom={zoom} reduced={reduced} data={data} />
      </div>
    </main>
  );
}
