"use client";

import { useState } from "react";
import type { MyResultDto } from "@/lib/lottery/types";
import { SiLoteriCardView } from "@/ui/gaming/SiLoteriCard";
import { lotteryState } from "@/ui/gaming/lottery-fixtures";

const lost = (number: string) => ({ number, won: false, result: "lost" as const });

const MY_RESULTS: MyResultDto[] = [
  {
    drawId: "r15",
    drawNo: 15,
    drawAt: "2026-12-15T15:22:00Z",
    number: "044",
    matchRule: "any_order",
    prize: 200,
    myTickets: [
      { number: "014", won: false, result: "won_2", digitsMatched: 2 },
      { number: "048", won: false, result: "won_2", digitsMatched: 2 },
      ...["125", "277", "358", "359", "455", "477"].map(lost),
    ],
  },
  {
    drawId: "r14",
    drawNo: 14,
    drawAt: "2026-12-15T15:21:00Z",
    number: "830",
    matchRule: "any_order",
    prize: 1200,
    myTickets: [
      { number: "038", won: true, result: "won", digitsMatched: 3 },
      { number: "305", won: false, result: "won_2", digitsMatched: 2 },
      ...["545", "804"].map(lost),
    ],
  },
  {
    drawId: "r13",
    drawNo: 13,
    drawAt: "2026-12-15T15:20:00Z",
    number: "512",
    matchRule: "exact",
    prize: 0,
    myTickets: ["215", "999"].map(lost),
  },
];

export function SiLoteriCardDemo() {
  const [now] = useState(() => Date.now());
  const state = lotteryState({ myResults: MY_RESULTS });
  const selling = state.selling && {
    ...state.selling,
    salesCloseAt: new Date(now + 20_000).toISOString(),
    drawAt: new Date(now + 29_000).toISOString(),
  };
  return (
    <div className="max-w-sm p-4">
      <SiLoteriCardView state={{ ...state, selling }} serverMs={now} />
    </div>
  );
}
