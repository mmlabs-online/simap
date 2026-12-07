import { notFound } from "next/navigation";

// Dev-only busy room for the VIS-05 frame-time check (GAME-029). The import stays inside this branch so production has no demo chunk.
export default async function DevRoomMapBusyPage() {
  if (process.env.NODE_ENV === "development") {
    const { BusyRoomDemo } = await import("./BusyRoomDemo");
    return <BusyRoomDemo />;
  }
  notFound();
}
