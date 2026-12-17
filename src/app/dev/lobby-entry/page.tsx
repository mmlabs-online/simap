import { notFound } from "next/navigation";

// Dev-only lobby entry-point demo (SIM-229.2, PRE-16). The import stays inside this branch so production has no demo chunk.
export default async function DevLobbyEntryPage() {
  if (process.env.NODE_ENV === "development") {
    const { LobbyEntryDemo } = await import("./LobbyEntryDemo");
    return <LobbyEntryDemo />;
  }
  notFound();
}
