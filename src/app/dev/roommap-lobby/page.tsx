import { notFound } from "next/navigation";

// Dev-only lobby map demo (SIM-229.3, PRE-16). The import stays inside this branch so production has no demo chunk.
export default async function DevRoomMapLobbyPage() {
  if (process.env.NODE_ENV === "development") {
    const { LobbyDemo } = await import("./LobbyDemo");
    return <LobbyDemo />;
  }
  notFound();
}
