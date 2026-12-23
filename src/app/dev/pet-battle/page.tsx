import { notFound } from "next/navigation";

// Dev-only pet battle sheets on a made-up arena room, without a sign-in or database (SIM-265).
// `?state=button|challenge|no-pet|accept|waiting|refusal|ended|ready|choose|chosen|reveal|give-up|win|lose|draw|void`
// (SIM-265.1 added the match states). The import stays inside this branch so production has no demo chunk.
export default async function DevPetBattlePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { PetBattleDemo } = await import("./PetBattleDemo");
    const q = await searchParams;
    return <PetBattleDemo state={q.state ?? "button"} />;
  }
  notFound();
}
