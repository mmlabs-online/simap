import { notFound } from "next/navigation";

// Dev-only Online list (check-in side panel) with fixture members, for screenshots without a sign-in or database.
// Two members have a stand-in profile photo; the others show their pixel head (D227).
export default async function DevWhosHerePage() {
  if (process.env.NODE_ENV === "development") {
    const { WhosHereDemo } = await import("./WhosHereDemo");
    return <WhosHereDemo />;
  }
  notFound();
}
