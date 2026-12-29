import { notFound } from "next/navigation";

// Dev-only page with the tug-of-war art (SIM-291). The import stays inside this branch so production has no demo chunk.
export default async function DevTugArtPage() {
  if (process.env.NODE_ENV === "development") {
    const { TugArtDemo } = await import("./TugArtDemo");
    return <TugArtDemo />;
  }
  notFound();
}
