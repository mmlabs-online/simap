import { notFound } from "next/navigation";

// Dev-only cookie history and Cookie rules with the xì dách rows, without a sign-in or database (SIM-288).
// `?state=player|banker|admin|rules`. The import stays inside this branch so production has no demo chunk.
export default async function DevXidachCookiesPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { XidachCookiesDemo } = await import("./XidachCookiesDemo");
    const { state } = await searchParams;
    return <XidachCookiesDemo state={state ?? "player"} />;
  }
  notFound();
}
