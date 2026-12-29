import { notFound } from "next/navigation";

// Dev-only room map with tug-of-war machines over a made-up read, without sign-in or database (SIM-295).
// `?state=free|busy|win|loss|off`, `n=1..10` machines, `rows=2` puts them in two adjacent rows, `row=0..5` their tile
// row, `zoom=0.4..4|fit`, `names=long`, `status=1`. `near=side|pair|walk` puts the players beside their machines, two
// next to each other, or one walking past; `near=0` away. The server's clock is an hour ahead.
// `play=1` (SIM-295.1) adds the own character (arrows and clicks walk it) and the real sheet over the made-up server of
// `/dev/tug`, with its `conn=` states; `take=<ms>` gives the machine under **Play** to another member after that long,
// `room=<ms>` shows another room after that long. `beside=kiosk-above|kiosk|arena|table|tet` puts that next to the
// first machine, with its buttons, in a room 16 tiles wide (`zoom=fit` as on the check-in page).
// The import stays inside this branch so production has no demo chunk.
export default async function DevTugMapPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { TugMapDemo } = await import("./TugMapDemo");
    const BESIDE = ["kiosk-above", "kiosk", "arena", "table", "tet"] as const;
    const besideOf = (v: string | undefined) => BESIDE.find((b) => b === v) ?? null;
    const q = await searchParams;
    const n = Number(q.n);
    const zoom = Number(q.zoom);
    const row = Number(q.row ?? 3);
    const near = q.near === "0" ? "far" : q.near;
    const ms = (v: string | undefined) => (Number(v) > 0 ? Number(v) : null);
    return (
      <TugMapDemo
        state={q.state ?? (q.play === "1" ? "free" : "busy")}
        play={
          q.play === "1"
            ? {
                conn: q.conn ?? "open",
                takeMs: ms(q.take),
                roomMs: ms(q.room),
                beside: besideOf(q.beside),
              }
            : null
        }
        n={Number.isInteger(n) && n >= 1 && n <= 10 ? n : 3}
        rows={q.rows === "2" ? 2 : 1}
        row={Number.isInteger(row) && row >= 0 && row <= 5 ? row : 3}
        zoom={q.zoom === "fit" ? "fit" : zoom >= 0.4 && zoom <= 4 ? zoom : 2}
        long={q.names === "long"}
        near={
          near === "side" || near === "pair" || near === "walk" || near === "far" ? near : "below"
        }
        status={q.status === "1"}
      />
    );
  }
  notFound();
}
