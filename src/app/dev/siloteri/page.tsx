import { notFound } from "next/navigation";

// Dev-only SiLoteri views with fixture data, for screenshots without a sign-in or database.
// D219 views (SIM-238): `?view=sheet|panel|card|history|celebration&rule=any_order|exact&issue=same&prize=100&reduced=1&results=1`.
// Older demos: `?n=<tickets on the slip>&held=1` is the Buy sheet with a second ticket already held; `?view=card`
// without `rule` is the card with My last results.
export default async function DevSiLoteriPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    rule?: string;
    issue?: string;
    prize?: string;
    reduced?: string;
    results?: string;
    n?: string;
    held?: string;
  }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const q = await searchParams;
    if (q.view === "card" && q.rule === undefined) {
      const { SiLoteriCardDemo } = await import("./SiLoteriCardDemo");
      return <SiLoteriCardDemo />;
    }
    if (q.view === undefined && (q.n !== undefined || q.held !== undefined)) {
      const { LotteryBuyDemo } = await import("./LotteryBuyDemo");
      return <LotteryBuyDemo count={Number(q.n ?? 2)} held={q.held === "1"} />;
    }
    const { SiLoteriDemo } = await import("./SiLoteriDemo");
    return (
      <SiLoteriDemo
        view={q.view ?? "sheet"}
        rule={q.rule === "exact" ? "exact" : "any_order"}
        same={q.issue === "same"}
        prize={Number(q.prize ?? 100)}
        reduced={q.reduced === "1"}
        results={q.results === "1"}
      />
    );
  }
  notFound();
}
