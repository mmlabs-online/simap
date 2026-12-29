import { notFound } from "next/navigation";

// Dev-only Gaming settings view with fixture data, for screenshots without a sign-in or database (SIM-237).
// `?h=<hours>&m=<minutes>` types an interval into the draft (SIM-245). Pet battles (SIM-263): `points=off`,
// `arenas=none|closed`, and `stake` / `cap` to type into the draft. Xì dách (SIM-282): `tables=none|closed`,
// `event=on`; `points=off` is shared. Tug-of-war (SIM-292): `machines=none|closed`; `points=off` and `event=on` are
// shared.
export default async function DevGamingPage({
  searchParams,
}: {
  searchParams: Promise<{
    h?: string;
    m?: string;
    points?: string;
    arenas?: string;
    stake?: string;
    cap?: string;
    tables?: string;
    event?: string;
    machines?: string;
  }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { GamingDemo } = await import("./GamingDemo");
    const { h, m, points, arenas, stake, cap, tables, event, machines } = await searchParams;
    return (
      <GamingDemo
        hours={h}
        minutes={m}
        points={points}
        arenas={arenas}
        stake={stake}
        cap={cap}
        tables={tables}
        event={event}
        machines={machines}
      />
    );
  }
  notFound();
}
