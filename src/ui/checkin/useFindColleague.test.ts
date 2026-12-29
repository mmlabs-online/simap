import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import type { FoundLobby } from "@/lib/find-colleague";
import { flush, hooks, render, unmount } from "@/test/hook-harness";

vi.mock("react", async () => (await import("@/test/hook-harness")).hookReact);

import type { PresenceApi } from "./presence-api";
import { useFindColleague } from "./useFindColleague";

const an = { id: "m1", displayName: "An" };
const lan = { id: "m2", displayName: "Lan" };
const lobby: FoundLobby = { roomId: "r-L", roomCode: "L", name: "Sảnh" };
const lobby2: FoundLobby = { roomId: "r-L2", roomCode: "L2", name: "Sảnh 2" };
const seat = (id: string, code: string, occupant: { id: string; displayName: string }) => ({
  id,
  code,
  roomId: `r-${code}`,
  roomCode: code,
  occupant,
});

type Presence = Awaited<ReturnType<PresenceApi["room"]>>;
const present = (roomId: string, memberId?: string, seatId: string | null = null) =>
  ({
    ok: true,
    value: { roomId, members: memberId ? [{ memberId, seatId }] : [] },
  }) as unknown as Presence;
const down: Presence = { ok: false, code: "unavailable" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function fake() {
  const server = {
    members: [an, lan],
    memberStatus: 200,
    /** Seat hits per searched name; a string is the error code of a failed search. */
    seats: { An: [seat("s1", "A", an)], Lan: [seat("s2", "B", lan)] } as Record<
      string,
      ReturnType<typeof seat>[] | string
    >,
    room: async (roomId: string): Promise<Presence> => present(roomId),
  };
  const fetched = vi.fn(async (input: string) => {
    const url = new URL(input, "http://x");
    if (url.pathname === "/api/chat/mentionable") {
      return server.memberStatus === 200
        ? json({ members: server.members })
        : json({ error: { code: "internal" } }, server.memberStatus);
    }
    const items = server.seats[url.searchParams.get("q")!] ?? [];
    return typeof items === "string"
      ? json({ error: { code: items } }, 500)
      : json({ seats: { items, nextCursor: null } });
  });
  const room = vi.fn((roomId: string) => server.room(roomId));
  return {
    server,
    fetched,
    room,
    apiFetch: fetched as unknown as ApiFetch,
    presenceApi: { room } as unknown as PresenceApi,
  };
}

type Fake = ReturnType<typeof fake>;
const run = (f: Fake, query: string, lobbies: readonly FoundLobby[] = [lobby]) =>
  render(() => useFindColleague(f.apiFetch, f.presenceApi, query, lobbies));
const result = () => hooks.result as ReturnType<typeof useFindColleague>;
const settle = async () => {
  await vi.advanceTimersByTimeAsync(150);
  flush();
};
const search = async (f: Fake, query = "an", lobbies?: readonly FoundLobby[]) => {
  run(f, query, lobbies);
  await settle();
  return result();
};
const summary = () => result().rows.map((r) => [r.member.id, r.seat?.id ?? null, r.checkedIn]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
});
afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useFindColleague with failed reads (BUG-041)", () => {
  it("T1 one failed lobby read keeps the seat rows and marks the result incomplete", async () => {
    const f = fake();
    f.server.room = async (id) => (id === "r-L" ? down : present(id));
    await search(f);
    expect(result().status).toBe("ready");
    expect(summary()).toEqual([
      ["m1", "s1", null],
      ["m2", "s2", null],
    ]);
    expect(result().incomplete).toBe(true);
  });

  it("T2 one failed seat-room read keeps the rows, its check-in unknown", async () => {
    const f = fake();
    f.server.room = async (id) => (id === "r-A" ? down : present(id));
    await search(f);
    expect(result().status).toBe("ready");
    expect(summary()).toEqual([
      ["m1", "s1", null],
      ["m2", "s2", false],
    ]);
    expect(result().incomplete).toBe(true);
  });

  it("T3 one failed seat search keeps the others and gives no 'No seat' row", async () => {
    const f = fake();
    f.server.seats.An = "internal";
    await search(f);
    expect(result().status).toBe("ready");
    expect(summary()).toEqual([["m2", "s2", false]]);
    expect(result().incomplete).toBe(true);

    unmount();
    const g = fake();
    g.server.members = [an];
    g.server.seats.An = "internal";
    await search(g);
    expect(result()).toMatchObject({ status: "ready", rows: [], incomplete: true });
  });

  it("T4 a failed member list, or every seat and presence read failing, is an error", async () => {
    const f = fake();
    f.server.memberStatus = 500;
    await search(f);
    expect(result()).toMatchObject({ status: "error", rows: [], incomplete: false });

    unmount();
    const g = fake();
    g.server.seats = { An: "internal", Lan: "internal" };
    g.server.room = async () => down;
    await search(g);
    expect(g.room).toHaveBeenCalled();
    expect(result()).toMatchObject({ status: "error", rows: [], incomplete: false });
  });

  it.each(["forbidden", "unauthenticated"])(
    "T4 an access refusal (%s) on one read is an error with no rows",
    async (code) => {
      const f = fake();
      f.server.room = async (id) => (id === "r-L2" ? { ok: false, code } : present(id));
      await search(f, "an", [lobby, lobby2]);
      expect(result()).toMatchObject({ status: "error", rows: [], incomplete: false });

      unmount();
      const g = fake();
      g.server.seats.An = code;
      await search(g);
      expect(result()).toMatchObject({ status: "error", rows: [], incomplete: false });
    },
  );

  it("T5 no matching member sends no seat or lobby read", async () => {
    const f = fake();
    await search(f, "zzz");
    expect(f.fetched).toHaveBeenCalledTimes(1);
    expect(f.room).not.toHaveBeenCalled();
    expect(result()).toMatchObject({ status: "ready", rows: [], incomplete: false });
  });

  it("T6 an overtaken search that fails late changes nothing", async () => {
    const f = fake();
    let fail!: (p: Presence) => void;
    f.server.room = (id) =>
      id === "r-L" ? new Promise<Presence>((resolve) => (fail = resolve)) : Promise.resolve(down);
    await search(f);
    expect(result().status).toBe("loading");

    f.server.room = async (id) => present(id);
    run(f, "lan");
    expect(result()).toMatchObject({ status: "loading", incomplete: false });
    await settle();
    fail(down);
    await settle();
    expect(result()).toMatchObject({ status: "ready", incomplete: false });
    expect(summary()).toEqual([["m2", "s2", false]]);
  });

  it("is not incomplete while the next search loads or after the box is cleared", async () => {
    const f = fake();
    f.server.room = async (id) => (id === "r-L" ? down : present(id));
    await search(f);
    expect(result().incomplete).toBe(true);
    expect(run(f, "lan")).toMatchObject({ status: "loading", incomplete: false });
    expect(run(f, "")).toMatchObject({ status: "idle", incomplete: false });
  });
});
