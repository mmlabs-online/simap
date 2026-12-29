import { notFound } from "next/navigation";

// Dev-only chat composer with the security check (D270), for screenshots without a sign-in or database. The site key
// is Cloudflare's published "force an interactive challenge" test key; `?result=refused` makes every post fail the check.
export default async function DevChatCheckPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const q = await searchParams;
    const { ChatCheckDemo } = await import("./ChatCheckDemo");
    return <ChatCheckDemo refused={q.result === "refused"} />;
  }
  notFound();
}
