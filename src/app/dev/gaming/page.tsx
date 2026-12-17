import { notFound } from "next/navigation";

// Dev-only Gaming settings view with fixture data, for screenshots without a sign-in or database (SIM-237).
// `?h=<hours>&m=<minutes>` types an interval into the draft (SIM-245).
export default async function DevGamingPage({
  searchParams,
}: {
  searchParams: Promise<{ h?: string; m?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { GamingDemo } = await import("./GamingDemo");
    const { h, m } = await searchParams;
    return <GamingDemo hours={h} minutes={m} />;
  }
  notFound();
}
