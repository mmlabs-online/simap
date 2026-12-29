import { notFound } from "next/navigation";

// Dev-only room map with tug-of-war machines over a made-up read, without sign-in or database (SIM-295).
// `?state=free|busy|win|loss|off`, `n=1..10` machines, `rows=2` puts them in two adjacent rows, `zoom=0.4..4`,
// `names=long`, `near=0` stands the players away from their machines. The server's clock is an hour ahead.
// The import stays inside this branch so production has no demo chunk.
export default async function DevTugMapPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { TugMapDemo } = await import("./TugMapDemo");
    const q = await searchParams;
    const n = Number(q.n);
    const zoom = Number(q.zoom);
    return (
      <TugMapDemo
        state={q.state ?? "busy"}
        n={Number.isInteger(n) && n >= 1 && n <= 10 ? n : 3}
        rows={q.rows === "2" ? 2 : 1}
        zoom={zoom >= 0.4 && zoom <= 4 ? zoom : 2}
        long={q.names === "long"}
        near={q.near !== "0"}
      />
    );
  }
  notFound();
}
