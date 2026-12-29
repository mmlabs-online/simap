import { notFound } from "next/navigation";

// Dev-only page with the xì dách table on the real room map (SIM-287). The import stays inside this branch so
// production has no demo chunk.
export default async function DevXidachMapPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
} = {}) {
  if (process.env.NODE_ENV === "development") {
    const { XidachMapDemo } = await import("./XidachMapDemo");
    return <XidachMapDemo query={(await searchParams) ?? {}} />;
  }
  notFound();
}
