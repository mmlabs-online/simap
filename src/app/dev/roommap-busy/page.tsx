import { notFound } from "next/navigation";

// Dev-only busy room for the VIS-05 frame-time check (GAME-029). The import stays inside this branch so production has no demo chunk.
// `?battle=1` (SIM-266) adds an arena with a looping pet battle. `?xidach=1` (SIM-287) adds a xì dách table with
// seven five-card hands face up. `?tug=1` (SIM-295) adds ten busy tug-of-war machines with their name labels.
export default async function DevRoomMapBusyPage({
  searchParams,
}: {
  searchParams?: Promise<{ battle?: string; xidach?: string; tug?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { BusyRoomDemo } = await import("./BusyRoomDemo");
    const q = await searchParams;
    return (
      <BusyRoomDemo battle={q?.battle === "1"} xidach={q?.xidach === "1"} tug={q?.tug === "1"} />
    );
  }
  notFound();
}
