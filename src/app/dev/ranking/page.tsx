import { notFound } from "next/navigation";

// Dev-only cookie boards with fixture data, for screenshots without a sign-in or database.
// `?view=ready|empty|error|loading|off|event|event-empty|settings|hold|hold-dialog|return-dialog&own=top|outside|none`.
export default async function DevRankingPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; own?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const q = await searchParams;
    const { RankingDemo } = await import("./RankingDemo");
    return <RankingDemo view={q.view ?? "ready"} own={q.own ?? "outside"} />;
  }
  notFound();
}
