import { notFound } from "next/navigation";

// Dev-only tug-of-war sheet over a made-up server, without a map, sign-in or database (SIM-294).
// `?state=ladder|beaten|poor|event|refused|failed|lost-start|late-start|lost-result|no-result|outdated|busy` presets the
// page's "Connection" choice; `pnpm demo:tug` builds the same into one HTML file.
// The import stays inside this branch so production has no demo chunk.
export default async function DevTugPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { TugDemo } = await import("./TugDemo");
    return <TugDemo state={(await searchParams).state} />;
  }
  notFound();
}
