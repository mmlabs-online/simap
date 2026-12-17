"use client";

import { useState } from "react";
import { LotteryBuySheetView } from "@/ui/gaming/LotteryBuySheet";
import { lotteryState } from "@/ui/gaming/lottery-fixtures";

const noop = () => {};
const NUMBERS = ["804", "545", "007", "312", "999", "120", "468", "073"];

export function LotteryBuyDemo({ count, held }: { count: number; held: boolean }) {
  const [slip, setSlip] = useState(() => NUMBERS.slice(0, Math.max(0, count)));
  const [now] = useState(() => Date.now());
  const state = lotteryState();
  const selling = state.selling && {
    ...state.selling,
    salesCloseAt: new Date(now + 600_000).toISOString(),
    drawAt: new Date(now + 660_000).toISOString(),
  };
  return (
    <LotteryBuySheetView
      open
      state={{ ...state, selling }}
      serverMs={now}
      gate={{ show: true }}
      buy={{
        pick: [null, null, null],
        slip,
        addIssue: null,
        bought: null,
        issues: slip.map((_, i) => (held && i === 1 ? "held" : null)),
        block: slip.length === 0 ? "empty" : null,
        remaining: 500 - slip.length,
        cap: 500,
        rule: "exact",
        price: 10,
        balance: 1155,
        busy: false,
        message: null,
        setDigit: noop,
        random: noop,
        add: noop,
        remove: (i) => setSlip((s) => s.filter((_, k) => k !== i)),
        clearBought: noop,
        submit: noop,
      }}
      onClose={noop}
    />
  );
}
