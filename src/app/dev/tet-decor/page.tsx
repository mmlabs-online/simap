import { notFound } from "next/navigation";

// Dev-only page with every Tết decor item placed (SIM-255). The import stays inside this branch so production has no demo chunk.
export default async function DevTetDecorPage() {
  if (process.env.NODE_ENV === "development") {
    const { TetDecorDemo } = await import("./TetDecorDemo");
    return <TetDecorDemo />;
  }
  notFound();
}
