import { notFound } from "next/navigation";

// Dev-only page with the pet arena and two pets on it (SIM-262). The import stays inside this branch so production has no demo chunk.
export default async function DevArenaPage() {
  if (process.env.NODE_ENV === "development") {
    const { ArenaDemo } = await import("./ArenaDemo");
    return <ArenaDemo />;
  }
  notFound();
}
