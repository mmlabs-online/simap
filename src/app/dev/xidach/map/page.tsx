import { notFound } from "next/navigation";

// Dev-only page with the xì dách table on the real room map (SIM-287). The import stays inside this branch so
// production has no demo chunk.
export default async function DevXidachMapPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
} = {}) {
  if (process.env.NODE_ENV === "development") {
    const query = (await searchParams) ?? {};
    // SIM-302.1: seven seated characters, to see the draw order of the set.
    if (query.sitters === "1") {
      const { XidachSittersDemo } = await import("./XidachSittersDemo");
      return <XidachSittersDemo zoom={Number(query.zoom ?? 2)} />;
    }
    // SIM-304: bet, walk to the chair and sit.
    if (query.walk === "1") {
      const { XidachWalkDemo } = await import("./XidachWalkDemo");
      return <XidachWalkDemo query={query} />;
    }
    const { XidachMapDemo } = await import("./XidachMapDemo");
    return <XidachMapDemo query={query} />;
  }
  notFound();
}
