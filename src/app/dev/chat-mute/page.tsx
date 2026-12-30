import { notFound } from "next/navigation";

// Dev-only room chat with the mute vote (PRE-08), over a made-up server, for screenshots without a sign-in or database.
// The import stays inside this branch so production has no demo chunk. Query: see `ChatMuteDemo`.
export default async function DevChatMutePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
} = {}) {
  if (process.env.NODE_ENV === "development") {
    const query = (await searchParams) ?? {};
    const { ChatMuteDemo } = await import("./ChatMuteDemo");
    return <ChatMuteDemo query={query} />;
  }
  notFound();
}
