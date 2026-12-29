import { notFound } from "next/navigation";

// Dev-only xì dách open, bet and waiting sheets over a made-up server, without a map, sign-in or database (SIM-285).
// `?state=open|bet|bet-no-cap|bank-used|waiting|waiting-bets|waiting-player|refusal|lost|busy|ended|chip`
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
