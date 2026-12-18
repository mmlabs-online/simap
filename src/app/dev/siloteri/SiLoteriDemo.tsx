"use client";

import type { MatchRule, LotteryStateDto } from "@/lib/lottery/types";
import type { CelebrationLine } from "@/lib/points/celebration";
import type { PointsHistoryItem } from "@/lib/points/history";
import { LotteryBuySheetView } from "@/ui/gaming/LotteryBuySheet";
import { LotteryPanelView } from "@/ui/gaming/LotteryPanel";
import { SiLoteriCardView } from "@/ui/gaming/SiLoteriCard";
import { draw, lotteryState, myResult, result } from "@/ui/gaming/lottery-fixtures";
import type { LotteryBuy } from "@/ui/gaming/useLotteryBuy";
import { CookieCelebrationDialog } from "@/ui/points/CookieCelebrationDialog";
import { HistoryList } from "@/ui/points/HistoryList";

const NOW = Date.parse("2026-12-17T08:00:00Z");
const noop = () => {};
const NONE = "";
const TITLE = "+1,534 cookies!";

type Props = {
  view: string;
  rule: MatchRule;
  same: boolean;
  prize: number;
  reduced: boolean;
  results: boolean;
};

const stateOf = (rule: MatchRule, prize: number, withResults: boolean): LotteryStateDto => {
  const any = rule === "any_order";
  const open = draw({
    drawNo: 12,
    drawAt: "2026-12-17T09:00:00Z",
    salesCloseAt: "2026-12-17T08:59:00Z",
    jackpot: 1234,
    myTickets: ["158", "007"],
    myRemaining: any ? 78 : 498,
    matchRule: rule,
    twoDigitPrize: any ? prize : 0,
  });
  const settled = result({
    id: "r11",
    drawNo: 11,
    drawAt: "2026-12-17T05:00:00Z",
    number: "158",
    matchRule: rule,
    twoDigitPrize: any ? prize : 0,
    twoDigitTicketCount: any ? 3 : 0,
    winningTicketCount: 1,
    prizePerTicket: 934,
    winners: null,
  });
  return lotteryState({
    serverNow: new Date(NOW).toISOString(),
    settings: { ...lotteryState().settings, twoDigitPrize: any ? prize : 0 },
    selling: open,
    results: withResults
      ? [
          settled,
          {
            ...settled,
            id: "r10",
            drawNo: 10,
            number: "472",
            twoDigitTicketCount: 0,
            winningTicketCount: 0,
          },
        ]
      : [],
    myResults: withResults
      ? [
          myResult({
            drawId: "r11",
            drawNo: 11,
            matchRule: rule,
            twoDigitPrize: any ? prize : 0,
            ...(any
              ? {}
              : {
                  prize: 934,
                  twoDigitCount: 0,
                  myTickets: [
                    { number: "007", won: false, result: "lost" as const },
                    { number: "158", won: true, result: "won" as const },
                  ],
                }),
          }),
        ]
      : [],
  });
};

const buyState = (rule: MatchRule, same: boolean): LotteryBuy => ({
  pick: same ? [1, 5, 8] : [5, 8, 1],
  slip: same ? ["581"] : ["042"],
  addIssue: same ? { reason: "same", as: "581", held: false } : null,
  bought: null,
  issues: [null],
  block: null,
  remaining: rule === "any_order" ? 78 : 498,
  cap: rule === "any_order" ? 80 : 500,
  rule,
  price: 5,
  balance: 120,
  busy: false,
  message: null,
  setDigit: noop,
  random: noop,
  add: noop,
  remove: noop,
  clearBought: noop,
  submit: noop,
});

const row = (
  id: string,
  source: PointsHistoryItem["source"],
  amount: number,
  lottery: PointsHistoryItem["lottery"],
): PointsHistoryItem => ({
  id,
  amount,
  source,
  reason: null,
  date: "2026-12-17",
  createdAt: "2026-12-17T06:01:00Z",
  actor: null,
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  lottery,
});

const HISTORY: PointsHistoryItem[] = [
  row("h1", "lottery_prize", 1234, {
    drawNo: 12,
    number: null,
    jackpotShare: 934,
    twoDigitCount: 3,
  }),
  row("h2", "lottery_prize", 300, { drawNo: 11, number: null, jackpotShare: 0, twoDigitCount: 3 }),
  row("h3", "lottery_prize", 450, {
    drawNo: 10,
    number: null,
    jackpotShare: 450,
    twoDigitCount: 0,
  }),
  row("h4", "lottery_ticket", -5, { drawNo: 12, number: "158" }),
];

export function SiLoteriDemo(p: Props) {
  const state = stateOf(p.rule, p.prize, p.results || p.view === "panel" || p.view === "card");
  const viewer = { checkedInRoomId: "r1", near: true, superAdmin: false };
  if (p.view === "panel") {
    return (
      <LotteryPanelView
        open
        status="ready"
        state={state}
        serverMs={NOW}
        viewer={viewer}
        announce=""
        onClose={noop}
        onRetry={noop}
      />
    );
  }
  if (p.view === "card") {
    return (
      <main className="mx-auto max-w-sm p-4">
        <SiLoteriCardView state={state} serverMs={NOW} />
      </main>
    );
  }
  if (p.view === "history") {
    return (
      <main className="mx-auto max-w-sm p-4">
        <HistoryList
          items={HISTORY}
          status="ready"
          errorCode={null}
          hasMore={false}
          loadingMore={false}
          onLoadMore={noop}
          onRetry={noop}
          emptyText={NONE}
          liveText={NONE}
          variant="member"
        />
      </main>
    );
  }
  if (p.view === "celebration") {
    const lines: CelebrationLine[] = [
      {
        kind: "lottery",
        amount: 1234,
        drawNo: 12,
        parts: { jackpot: 934, twoDigitCount: 3, twoDigitAmount: 300 },
      },
      {
        kind: "lottery",
        amount: 300,
        drawNo: 11,
        parts: { jackpot: 0, twoDigitCount: 3, twoDigitAmount: 300 },
      },
    ];
    return (
      <CookieCelebrationDialog
        open
        title={TITLE}
        lines={lines}
        more={0}
        cutoff={null}
        reducedMotion={p.reduced}
        onClose={noop}
      />
    );
  }
  return (
    <LotteryBuySheetView
      open
      state={state}
      serverMs={NOW}
      gate={{ show: true }}
      buy={buyState(p.rule, p.same)}
      onClose={noop}
    />
  );
}
