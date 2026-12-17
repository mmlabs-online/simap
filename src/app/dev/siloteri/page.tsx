import { notFound } from "next/navigation";

// Dev-only SiLoteri Buy sheet and card with fixture data, for screenshots without a sign-in or database.
// `?view=card` shows the card with My last results; else the Buy sheet: `?n=<tickets on the slip>&held=1` marks the
// second ticket as already held.
export default async function DevSiLoteriPage({
  searchParams,
}: {
  searchParams: Promise<{ n?: string; held?: string; view?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const q = await searchParams;
    if (q.view === "card") {
      const { SiLoteriCardDemo } = await import("./SiLoteriCardDemo");
      return <SiLoteriCardDemo />;
    }
    const { LotteryBuyDemo } = await import("./LotteryBuyDemo");
    return <LotteryBuyDemo count={Number(q.n ?? 2)} held={q.held === "1"} />;
  }
  notFound();
}
