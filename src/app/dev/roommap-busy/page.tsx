import { notFound } from "next/navigation";

// Dev-only busy room for the VIS-05 frame-time check (GAME-029). The import stays inside this branch so production has no demo chunk.
// `?battle=1` (SIM-266) adds an arena with a looping pet battle.
export default async function DevRoomMapBusyPage({
  searchParams,
}: {
  searchParams?: Promise<{ battle?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { BusyRoomDemo } = await import("./BusyRoomDemo");
    return <BusyRoomDemo battle={(await searchParams)?.battle === "1"} />;
  }
  notFound();
}
