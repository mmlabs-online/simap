"use client";

import { toPublicSettings, type PointsHistoryItem } from "@/lib/points/history";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { TUG_FEE, TUG_OPPONENTS, type TugOpponentId } from "@/lib/tug/rules";
import { pointsCopy } from "@/ui/copy/points";
import { buildCookieRules } from "@/ui/points/cookie-rules-rows";
import { CookieRulesView } from "@/ui/points/CookieRulesView";
import { HistoryList } from "@/ui/points/HistoryList";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";

const row = (
  id: string,
  source: "tug_play" | "tug_reward",
  opponent: TugOpponentId,
): PointsHistoryItem => ({
  id,
  source,
  amount: source === "tug_play" ? -TUG_FEE : TUG_OPPONENTS.find((o) => o.id === opponent)!.reward,
  reason: null,
  date: "2026-12-29",
  createdAt: "2026-12-29T03:00:00Z",
  actor: null,
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  tug: { opponent },
});

/** Newest first: a lost dragon match, three paid wins and a second cat win of the week, which paid nothing. */
const ROWS = [
  row("1", "tug_play", "dragon"),
  row("2", "tug_reward", "monkey"),
  row("3", "tug_play", "monkey"),
  row("4", "tug_reward", "buffalo"),
  row("5", "tug_play", "buffalo"),
  row("6", "tug_play", "cat"),
  row("7", "tug_reward", "cat"),
  row("8", "tug_play", "cat"),
];

function History({ admin }: { admin?: boolean }) {
  return (
    <div className="max-w-xl">
      <HistoryList
        items={ROWS}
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
    false,
    true,
  );
  return (
    <CookieRulesView gate="on" status="ready" rules={rules} errorCode={null} onRetry={() => {}} />
  );
}

export function TugCookiesDemo({ state }: { state: string }) {
  return (
    <main className="p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      {state === "rules" ? <Rules /> : <History admin={state === "admin"} />}
    </main>
  );
}
