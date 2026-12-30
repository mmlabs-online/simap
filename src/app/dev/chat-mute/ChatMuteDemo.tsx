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
import { AuditView } from "@/ui/audit/AuditView";
import { EMPTY_FILTERS } from "@/ui/audit/audit-state";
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

/**
 * A made-up room of the chat routes. `state`: button (default), vote, agreed, declined, ended (by declines), target,
 * muted or othermuted.
 */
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
  const votes: {
    id: string;
    target: typeof lan;
    count: number;
    voted: boolean;
    declines: number;
    declined: boolean;
    ends: number;
  }[] = [];
  const declinedVotes: { id: string; target: typeof lan; ends: number }[] = [];
  const muted: { memberId: string; displayName: string; ends: number }[] = [];
  const open = (target: typeof lan, count: number, voted: boolean, s: number) =>
    votes.push({
      id: `v${target.memberId}`,
      target,
      count,
      voted,
      declines: Number(q.declines ?? 0),
      declined: false,
      ends: Date.now() + s * 1000,
    });
  const endByDeclines = (id: string, target: typeof lan, ends: number) =>
    declinedVotes.push({ id, target, ends: ends + MUTE_LIMITS.declinedShowS * 1000 });
  const voteS = left || MUTE_LIMITS.voteS;
  if (state === "vote") open(lan, Number(q.count ?? 1), false, voteS);
  if (state === "declined") {
    open(lan, Number(q.count ?? 1), false, voteS);
    votes[0]!.declined = true;
    votes[0]!.declines = Math.max(1, votes[0]!.declines);
  }
  if (q.two === "1") open({ memberId: "m3", displayName: "Minh" }, 1, false, voteS);
  if (state === "ended") endByDeclines(`v${lan.memberId}`, lan, Date.now() + voteS * 1000);
  if (state === "agreed") open(lan, 2, true, voteS);
  if (state === "target") open({ memberId: ME, displayName: "Me" }, 2, false, voteS);
  if (state === "muted") muteMe(left || MUTE_LIMITS.muteMin * 60);
  if (state === "othermuted") {
    for (const who of [lan, { memberId: "m3", displayName: "Minh" }]) {
      muted.push({ ...who, ends: Date.now() + (left || MUTE_LIMITS.muteMin * 60) * 1000 });
    }
  }

  const secondsTo = (ends: number) => Math.ceil((ends - Date.now()) / 1000);
  const mute = (): ChatMuteState => ({
    votes: votes
      .filter((v) => secondsTo(v.ends) > 0)
      .map(({ ends, ...v }) => ({ ...v, endsInS: secondsTo(ends) })),
    declinedVotes: declinedVotes
      .filter((v) => secondsTo(v.ends) > 0)
      .map(({ ends, ...v }) => ({ ...v, endsInS: secondsTo(ends) })),
    // An Admin also gets the own mute in the list.
    muted: [
      ...muted,
      ...(q.admin === "1" ? [{ memberId: ME, displayName: "Me", ...mineEnds }] : []),
    ]
      .map((m) => ({
        memberId: m.memberId,
        displayName: m.displayName,
        ends: "at" in m ? m.at : m.ends,
      }))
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
    if (!v || v.voted || v.declined || secondsTo(v.ends) <= 0) return;
    v.voted = true;
    v.count += 1;
    if (v.count < MUTE_LIMITS.needed) return;
    votes.splice(votes.indexOf(v), 1);
    muted.push({ ...v.target, ends: Date.now() + MUTE_LIMITS.muteMin * 60_000 });
  };

  const decline = (id: string) => {
    const v = votes.find((o) => o.id === id);
    if (!v || v.voted || v.declined || secondsTo(v.ends) <= 0) return;
    v.declined = true;
    v.declines += 1;
    if (v.declines < MUTE_LIMITS.needed) return;
    votes.splice(votes.indexOf(v), 1);
    endByDeclines(v.id, v.target, v.ends);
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
    if (url.pathname.startsWith("/api/chat/mutes/")) {
      await new Promise((r) => setTimeout(r, 300));
      if (q.refuse) return refuse(q.refuse);
      const memberId = url.pathname.split("/").pop()!;
      const i = muted.findIndex((m) => m.memberId === memberId);
      if (i >= 0) muted.splice(i, 1);
      if (memberId === ME) mineEnds.at = 0;
      return json({ ended: true });
    }
    if (url.pathname.includes("/mute-votes")) {
      // Slow enough to see the sending state.
      await new Promise((r) => setTimeout(r, 300));
      // `outcome`: someone else's vote decided it just before this press.
      if (q.outcome && votes[0]) {
        const v = votes.shift()!;
        if (q.outcome === "declined") endByDeclines(v.id, v.target, v.ends);
        else muted.push({ ...v.target, ends: Date.now() + MUTE_LIMITS.muteMin * 60_000 });
        return refuse("mute_vote_closed");
      }
      // A vote the server calls closed is no longer in its list either.
      if (q.refuse === "mute_vote_closed") votes.length = 0;
      if (q.refuse) return refuse(q.refuse);
      if (secondsTo(mineEnds.at) > 0) return refuse("chat_muted");
      const [, voteId, side] = /mute-votes\/([^/]+)\/(agree|decline)/.exec(url.pathname) ?? [];
      if (voteId) (side === "agree" ? agree : decline)(voteId);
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
 * The real chat panel of one room over the made-up server. Query: `state`, `left=<seconds>`, `count=2`,
 * `declines=<0-2>`, `two=1` (a second vote), `draft=1`,
 * `image=1`, `long=1`, `admin=1` (Unsend on other people's messages, End mute, the own mute in the list),
 * `refuse=<code>` (votes and End mute), `outcome=<declined|muted>` (the first press finds the vote decided),
 * `check=1`, `audit=1` (the audit screen instead). From the console:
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

/** The audit screen with one made-up row of each chat mute action. */
function DemoAudit() {
  const [an, binh, chi, lan, dung] = ["1", "2", "3", "4", "5"].map(
    (n) => `${n.repeat(8)}-0000-4000-8000-000000000000`,
  ) as [string, string, string, string, string];
  const people = { [an]: "An", [binh]: "Bình", [chi]: "Chi", [lan]: "Lan", [dung]: "Dũng" };
  const room = { voteId: "9b1c7f0e-2d4a-4c55-8f1e-3a6b9d0c2e11", roomId: "R1" };
  const endsAt = "2026-12-30T07:32:00.000Z";
  const row = (
    id: string,
    action: string,
    by: string,
    meta: Record<string, unknown>,
    at: string,
  ) => ({
    id,
    actor: { sub: by, displayName: people[by]! },
    action,
    entity: "member",
    entityId: lan,
    meta,
    people,
    at,
  });
  const noop = () => {};
  return (
    <main data-demo-fixture={DEMO_FIXTURE_MARKER} className="bg-canvas py-4 text-text-primary">
      <AuditView
        status="ready"
        items={[
          row(
            "4",
            "chat.mute_vote.declined",
            dung,
            { ...room, startedBy: an, decliners: [binh, chi, dung] },
            "2026-12-30T07:25:00.000000Z",
          ),
          row("3", "chat.mute.end", an, { ...room, endsAt }, "2026-12-30T07:20:00.000000Z"),
          row(
            "2",
            "chat.mute",
            chi,
            { ...room, startedBy: an, voters: [an, binh, chi], endsAt },
            "2026-12-30T07:17:00.000000Z",
          ),
          row("1", "chat.mute_vote.start", an, room, "2026-12-30T07:16:40.000000Z"),
        ]}
        facets={{ actors: [], entities: ["member"] }}
        filters={EMPTY_FILTERS}
        rangeInvalid={false}
        hasMore={false}
        loadingMore={false}
        errorCode={null}
        onFilters={noop}
        onReset={noop}
        onRetry={noop}
        onLoadMore={noop}
      />
    </main>
  );
}

export function ChatMuteDemo({ query }: { query: Query }) {
  if (query.audit === "1") return <DemoAudit />;
  return (
    <main
      data-demo-fixture={DEMO_FIXTURE_MARKER}
      className="mx-auto flex h-dvh max-w-sm flex-col bg-surface p-4 text-text-primary"
    >
      <DemoMuteChat query={query} />
    </main>
  );
}
