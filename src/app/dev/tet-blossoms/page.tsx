import { notFound } from "next/navigation";

// Dev-only review sheet of the Tết falling-blossom art (SIM-256, OQ-339). `?theme=light|dark`.
export default async function DevTetBlossomsPage({
  searchParams,
}: {
  searchParams: Promise<{ theme?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const q = await searchParams;
    const { TetBlossomsDemo } = await import("./TetBlossomsDemo");
    return <TetBlossomsDemo theme={q.theme === "dark" ? "dark" : "light"} />;
  }
  notFound();
}
