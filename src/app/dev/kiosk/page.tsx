import { notFound } from "next/navigation";

// Dev-only SiLoteri kiosk demo with fixture data, for screenshots without a sign-in or database (SIM-246).
// `?interval=<minutes>&left=<seconds to the draw>&moment=<seconds into the draw moment>&reduced=1`.
export default async function DevKioskPage({
  searchParams,
}: {
  searchParams: Promise<{ interval?: string; left?: string; moment?: string; reduced?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { KioskDemo } = await import("./KioskDemo");
    const q = await searchParams;
    return (
      <KioskDemo
        interval={Number(q.interval ?? 240)}
        left={Number(q.left ?? 600)}
        moment={q.moment === undefined ? null : Number(q.moment)}
        reduced={q.reduced === "1"}
      />
    );
  }
  notFound();
}
