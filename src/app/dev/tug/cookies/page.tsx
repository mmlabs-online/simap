import { notFound } from "next/navigation";

// Dev-only cookie history and Cookie rules with the tug-of-war rows, without a sign-in or database (SIM-296).
// `?state=member|admin|rules`. The import stays inside this branch so production has no demo chunk.
export default async function DevTugCookiesPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { TugCookiesDemo } = await import("./TugCookiesDemo");
    const { state } = await searchParams;
    return <TugCookiesDemo state={state ?? "member"} />;
  }
  notFound();
}
