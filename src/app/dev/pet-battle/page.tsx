import { notFound } from "next/navigation";

// Dev-only pet battle sheets on a made-up arena room, without a sign-in or database (SIM-265).
// `?state=button|challenge|no-pet|accept|waiting|refusal|limited|ended|ready|choose|chosen|reveal|give-up|win|lose|draw|void`
// (SIM-265.1 added the match states). The import stays inside this branch so production has no demo chunk.
// Cookie history and Cookie rules with battle rows: `?state=history|rules`.
// The room map (SIM-266): `?state=map-open|map-ready|map-choose|map-reveal|map-result|arena-removed|map-play|map-fight`
// with `&pets=small|large|butterfly|upload`, `&moves=attack-guard|…|none-attack`, `&end=win|forfeit|draw|void`,
// `&zoom=0.6`, `&at=top` (the arena at the top edge).
// `map-fight` (SIM-273) loops one revealed round: `&moves=all` steps through every pair, `&late=1500` holds the round
// back that many ms after it resolved, `&style=headbutt|pounce|dash|all` picks the attack (SIM-275). `&pets=<a>,<b>`
// also takes two bundled pet ids, or `upload`.
export default async function DevPetBattlePage({
  searchParams,
}: {
  searchParams: Promise<{
    state?: string;
    pets?: string;
    moves?: string;
    end?: string;
    zoom?: string;
    at?: string;
    late?: string;
    style?: string;
  }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { PetBattleDemo } = await import("./PetBattleDemo");
    const q = await searchParams;
    const map = {
      pets: q.pets ?? "small",
      moves: q.moves ?? "attack-guard",
      end: q.end ?? "win",
      zoom: Number(q.zoom) || 1,
      top: q.at === "top",
      late: Number(q.late) || 0,
      style: q.style,
    };
    return <PetBattleDemo state={q.state ?? "button"} map={map} />;
  }
  notFound();
}
