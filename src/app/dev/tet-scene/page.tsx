import { notFound } from "next/navigation";

// Dev-only page with the Tết corner placed (SIM-297). The import stays inside this branch so production has no demo chunk.
export default async function DevTetScenePage() {
  if (process.env.NODE_ENV === "development") {
    const { TetSceneDemo } = await import("./TetSceneDemo");
    return <TetSceneDemo />;
  }
  notFound();
}
