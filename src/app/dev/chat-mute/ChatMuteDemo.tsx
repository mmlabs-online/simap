"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import { MUTE_LIMITS, type ChatMuteState } from "@/lib/chat/mute";
import type { ChatMessageDto } from "@/lib/chat/types";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { fromAvatarLook } from "@/lib/sprites/character";
import { ChatComposer } from "@/ui/checkin/ChatComposer";
import { ChatDropZone } from "@/ui/checkin/ChatDropZone";
import { RoomChat } from "@/ui/checkin/RoomChat";
import { useChatPanel } from "@/ui/checkin/useChatPanel";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";

// Cloudflare's published "force an interactive challenge" test key.
const SITE_KEY = "3x00000000000000000000FF";
const ME = "m1";
const LAN = { memberId: "m2", displayName: "Lan" };
const LONG = "Nguyễn Thị Phương Thảo Trần Hoàng Bảo Ngọc Quỳnhxxxxxxxxxxxxxxxxxxxxxxxx";
const WRITE_STATUS: Record<string, number> = {
  too_many_mute_requests: 429,
  unavailable: 503,
  already_muted: 409,
  mute_vote_recent: 409,
  mute_vote_closed: 409,
  not_found: 404,
};

type Query = Record<string, string | undefined>;

const author = (memberId: string, displayName: string) => ({
  memberId,
  displayName,
  character: fromAvatarLook(lookFromChoice(derivedChoice(memberId))),
  hasPhoto: false,
  photoVersion: 0,
});

/** A made-up room of the chat routes. `state`: button (default), vote, agreed, target or muted. */
function demoServer(q: Query) {
  const state = q.state ?? "button";
  const lan = q.long === "1" ? { ...LAN, displayName: LONG } : LAN;
  const people = [author(lan.memberId, lan.displayName), author("m3", "Minh"), author(ME, "Me")];
  const at = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
  const lines = [
    [1, "Morning all"],
    [1, "Is the meeting room free after lunch?"],
    [2, "I think so"],
    [0, "Buy my stuff!!!"],
    [0, "Buy it now!!!"],
    [1, "Please stop"],
    [2, "Lunch at 12?"],
    [0, "BUY BUY BUY"],
  ] as const;
  const messages: ChatMessageDto[] = lines.map(([who, body], i) => ({
    id: String(i + 1),
    author: people[who]!,
    createdAt: at((lines.length - i) * 60_000),
    body,
    deleted: false,
  }));

  const left = Number(q.left ?? 0);
  const mineEnds = { at: 0 };
  const muteMe = (s: number) => (mineEnds.at = Date.now() + s * 1000);
  const votes: { id: string; target: typeof lan; count: number; voted: boolean; ends: number }[] =
    [];
  const muted: { memberId: string; displayName: string; ends: number }[] = [];
  const open = (target: typeof lan, count: number, voted: boolean, s: number) =>
    votes.push({ id: `v${target.memberId}`, target, count, voted, ends: Date.now() + s * 1000 });
  const voteS = left || MUTE_LIMITS.voteS;
  if (state === "vote") open(lan, Number(q.count ?? 1), false, voteS);
  if (state === "agreed") open(lan, 2, true, voteS);
  if (state === "target") open({ memberId: ME, displayName: "Me" }, 2, false, voteS);
  if (state === "muted") muteMe(left || MUTE_LIMITS.muteMin * 60);

  const secondsTo = (ends: number) => Math.ceil((ends - Date.now()) / 1000);
  const mute = (): ChatMuteState => ({
    votes: votes
      .filter((v) => secondsTo(v.ends) > 0)
      .map(({ ends, ...v }) => ({ ...v, endsInS: secondsTo(ends) })),
    muted: muted
      .filter((m) => secondsTo(m.ends) > 0)
      .map(({ ends, ...m }) => ({
        ...m,
        endsAt: new Date(ends).toISOString(),
        endsInS: secondsTo(ends),
      })),
    mine:
      secondsTo(mineEnds.at) > 0
        ? { endsAt: new Date(mineEnds.at).toISOString(), endsInS: secondsTo(mineEnds.at) }
        : null,
  });
  const agree = (id: string) => {
    const v = votes.find((o) => o.id === id);
    if (!v || v.voted || secondsTo(v.ends) <= 0) return;
    v.voted = true;
    v.count += 1;
    if (v.count < MUTE_LIMITS.needed) return;
    votes.splice(votes.indexOf(v), 1);
    muted.push({ ...v.target, ends: Date.now() + MUTE_LIMITS.muteMin * 60_000 });
  };

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const refuse = (code: string) => json({ error: { code } }, WRITE_STATUS[code] ?? 422);
  const calls: string[] = [];

  const apiFetch: ApiFetch = async (path, init) => {
    const method = init?.method ?? "GET";
    const url = new URL(path, "http://demo");
    if (method !== "GET") calls.push(`${method} ${url.pathname}`);
    if (url.pathname === "/api/me") return json({ access: "member", member: { id: ME } });
    if (url.pathname.endsWith("/mentionable")) return json({ members: [] });
    if (url.pathname.endsWith("/read")) return json({ unread: 0, lastReadId: "8" });
    if (url.pathname.includes("/mute-votes")) {
      // Slow enough to see the sending state.
      await new Promise((r) => setTimeout(r, 300));
      // A vote the server calls closed is no longer in its list either.
      if (q.refuse === "mute_vote_closed") votes.length = 0;
      if (q.refuse) return refuse(q.refuse);
      if (secondsTo(mineEnds.at) > 0) return refuse("chat_muted");
      const voteId = /mute-votes\/([^/]+)\/agree/.exec(url.pathname)?.[1];
      if (voteId) agree(voteId);
      else {
        const { messageId } = JSON.parse(String(init?.body)) as { messageId: string };
        const who = messages.find((m) => m.id === messageId)!.author;
        const existing = votes.find((v) => v.target.memberId === who.memberId);
        if (existing) agree(existing.id);
        else
          open(
            { memberId: who.memberId, displayName: who.displayName },
            1,
            true,
            MUTE_LIMITS.voteS,
          );
      }
      return json({ mute: mute() });
    }
    if (method === "POST") {
      if (secondsTo(mineEnds.at) > 0) return refuse("chat_muted");
      const message = {
        id: String(messages.length + 1),
        author: people[2]!,
        createdAt: at(0),
        body: (JSON.parse(String(init?.body)) as { body: string }).body,
        deleted: false,
      };
      messages.push(message);
      return json({ message });
    }
    const after = url.searchParams.get("after");
    return json({
      roomId: "demo",
      messages: after ? messages.filter((m) => Number(m.id) > Number(after)) : messages,
      hasMore: false,
      canPost: true,
      deletedIds: [],
      deletedCursor: "0",
      unread: 0,
      lastReadId: "8",
      postCheckSiteKey: q.check === "1" ? SITE_KEY : null,
      mute: mute(),
    });
  };
  return { apiFetch, muteMe, calls };
}

async function demoImage(): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "seagreen";
  ctx.fillRect(0, 0, 96, 96);
  ctx.fillStyle = "goldenrod";
  ctx.fillRect(24, 24, 48, 48);
  return new Promise((done) => canvas.toBlob((b) => done(b!), "image/png"));
}

/**
 * The real chat panel of one room over the made-up server. Query: `state`, `left=<seconds>`, `count=2`, `draft=1`,
 * `image=1`, `long=1`, `admin=1` (Unsend on other people's messages), `refuse=<code>`, `check=1`. From the console:
 * `demoMuteMe(seconds)` mutes the viewer, `demoCalls` lists the writes.
 */
export function DemoMuteChat({ query: q }: { query: Query }) {
  const [server] = useState(() => demoServer(q));
  const panel = useChatPanel(
    server.apiFetch,
    "demo",
    true,
    q.admin === "1" ? "admin" : "user",
    false,
  );
  const { setDraft, image } = panel.composer;
  const { atlas } = useAtlas();

  useEffect(() => {
    const w = window as unknown as { demoMuteMe?: (s: number) => void; demoCalls?: string[] };
    w.demoMuteMe = (s) => {
      server.muteMe(s);
      void panel.refreshNow();
    };
    w.demoCalls = server.calls;
  }, [server, panel.refreshNow]);

  // The draft and the image as typed before the mute, once the room is loaded.
  const filled = useRef(false);
  const ready = panel.view.status === "ready";
  useEffect(() => {
    if (!ready || filled.current) return;
    filled.current = true;
    if (q.draft === "1") setDraft("See you at the stand-up");
    if (q.image === "1") void demoImage().then((b) => image.attach(b));
  }, [ready, q.draft, q.image, setDraft, image.attach]);

  const now = useMemo(() => new Date(), []);
  return (
    <ChatDropZone
      shown
      enabled={panel.composer.mode === "compose"}
      onFile={(f) => void image.attach(f)}
      onRefuse={image.refuse}
    >
      <RoomChat
        {...panel.view}
        atlas={atlas}
        now={now}
        composer={<ChatComposer {...panel.composer} />}
      />
    </ChatDropZone>
  );
}

export function ChatMuteDemo({ query }: { query: Query }) {
  return (
    <main
      data-demo-fixture={DEMO_FIXTURE_MARKER}
      className="mx-auto flex h-dvh max-w-sm flex-col bg-surface p-4 text-text-primary"
    >
      <DemoMuteChat query={query} />
    </main>
  );
}
