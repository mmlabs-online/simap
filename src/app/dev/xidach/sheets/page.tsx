import { notFound } from "next/navigation";

// Dev-only xì dách sheets over a made-up server, without a map, sign-in or database (SIM-285, SIM-286).
// `?state=open|bet|bet-no-cap|bank-used|waiting|waiting-bets|waiting-player|refusal|lost|busy|ended|chip`
// `?state=play|play-banker|play-7|stood|under-16|quac|ngu-linh|special|banker-turn|drawing|last-seconds`
// `?state=win|lose|tie|banker-win|banker-even|lose-5|reveal-7|nobody-drew|last|flow` (`flow`: bet, and a whole round follows)
// The import stays inside this branch so production has no demo chunk.
export default async function DevXidachSheetsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { SheetsDemo } = await import("./SheetsDemo");
    return <SheetsDemo state={(await searchParams).state ?? "open"} />;
  }
  notFound();
}
