import { notFound } from "next/navigation";

// Dev-only room chat with fixture messages from authors without a seat, for screenshots without a sign-in or
// database. `?lobby=0` shows a seat room (avatars dimmed, D100); the default is a lobby (avatars plain).
export default async function DevLobbyChatPage({
  searchParams,
}: {
  searchParams: Promise<{ lobby?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const q = await searchParams;
    const { LobbyChatDemo } = await import("./LobbyChatDemo");
    return <LobbyChatDemo lobby={q.lobby !== "0"} />;
  }
  notFound();
}
