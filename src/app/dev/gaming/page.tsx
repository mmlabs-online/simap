import { notFound } from "next/navigation";

// Dev-only Gaming settings view with fixture data, for screenshots without a sign-in or database (SIM-237).
export default async function DevGamingPage() {
  if (process.env.NODE_ENV === "development") {
    const { GamingDemo } = await import("./GamingDemo");
    return <GamingDemo />;
  }
  notFound();
}
