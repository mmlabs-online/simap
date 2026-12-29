import { notFound } from "next/navigation";

// Dev-only page with the xì dách table and cards (SIM-281). The import stays inside this branch so production has no demo chunk.
export default async function DevXidachPage() {
  if (process.env.NODE_ENV === "development") {
    const { XidachDemo } = await import("./XidachDemo");
    return <XidachDemo />;
  }
  notFound();
}
