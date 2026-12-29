"use client";

import { toPublicSettings, type PointsHistoryItem, type XidachHistory } from "@/lib/points/history";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { pointsCopy } from "@/ui/copy/points";
import { buildCookieRules } from "@/ui/points/cookie-rules-rows";
import { CookieRulesView } from "@/ui/points/CookieRulesView";
import { HistoryList } from "@/ui/points/HistoryList";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";

const row = (
  id: string,
  source: "xidach_hold" | "xidach_return",
  amount: number,
  xidach: XidachHistory,
): PointsHistoryItem => ({
  id,
  source,
  amount,
  reason: null,
  date: "2026-12-29",
  createdAt: "2026-12-29T03:00:00Z",
  actor: null,
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  xidach,
});
const player = (amount: number | null): XidachHistory => ({
  role: "player",
  others: [{ displayName: "Đặng Thị Phương Thảo", amount }],
});
const banker = (amounts: (number | null)[]): XidachHistory => ({
  role: "banker",
  others: [
    "Đặng Thị Phương Thảo",
    "Nguyễn Hoàng Khánh Linh",
    "Trần Lê Quỳnh Anh",
    "Phạm Đức Thắng",
    "Huỳnh Ngọc Bảo Trâm",
    "Võ Thị Thanh Huyền",
  ]
    .slice(0, amounts.length)
    .map((displayName, i) => ({ displayName, amount: amounts[i]! })),
});

/** Newest first: a running round, a tie, a lost round, a win and one of which nothing came back. */
const PLAYER = [
  row("1", "xidach_hold", -20, player(null)),
  row("2", "xidach_return", 20, player(0)),
  row("3", "xidach_hold", -20, player(0)),
  row("4", "xidach_return", 10, player(-10)),
  row("5", "xidach_hold", -20, player(-10)),
  row("6", "xidach_return", 40, player(20)),
  row("7", "xidach_hold", -20, player(20)),
  row("8", "xidach_hold", -40, player(-40)),
];
const SIX = [-10, 20, 0, -10, 40, -20];
const BANKER = [
  row("1", "xidach_hold", -120, banker([null, null, null, null, null, null])),
  row("2", "xidach_return", 140, banker(SIX)),
  row("3", "xidach_hold", -120, banker(SIX)),
  row("4", "xidach_return", 60, banker([])),
  row("5", "xidach_hold", -60, banker([])),
  row("6", "xidach_hold", -60, banker([-40, -20])),
];

function History({ items, admin }: { items: PointsHistoryItem[]; admin?: boolean }) {
  return (
    <div className="max-w-xl">
      <HistoryList
        items={items}
        status="ready"
        errorCode={null}
        hasMore={false}
        loadingMore={false}
        onLoadMore={() => {}}
        onRetry={() => {}}
        emptyText={pointsCopy.history.empty}
        liveText=""
        {...(admin ? { onReverse: () => {} } : { variant: "member" as const })}
      />
    </div>
  );
}

function Rules() {
  const rules = buildCookieRules(
    { ...toPublicSettings(POINTS_DEFAULTS), enabled: true },
    { count: 2, more: false },
    [{ price: 5, hidden: false }],
    null,
    null,
    true,
  );
  return (
    <CookieRulesView gate="on" status="ready" rules={rules} errorCode={null} onRetry={() => {}} />
  );
}

export function XidachCookiesDemo({ state }: { state: string }) {
  return (
    <main className="p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      {state === "rules" ? (
        <Rules />
      ) : state === "banker" ? (
        <History items={BANKER} />
      ) : state === "admin" ? (
        <History items={BANKER} admin />
      ) : (
        <History items={PLAYER} />
      )}
    </main>
  );
}
