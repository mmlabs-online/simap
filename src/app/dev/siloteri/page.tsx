import { notFound } from "next/navigation";

// Dev-only SiLoteri D219 views with fixture data, for screenshots without a sign-in or database (SIM-238).
// `?view=sheet|panel|card|history|celebration&rule=any_order|exact&issue=same&prize=100&reduced=1&results=1`.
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
  }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { SiLoteriDemo } = await import("./SiLoteriDemo");
    const q = await searchParams;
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
