import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LoungeItem, LoungeState } from "@/lib/music/lounge";
import type { OrgScope } from "@/server/http/org-scope";

const signal = vi.fn();
vi.mock("@/server/realtime", () => ({
  signalRoomLocal: (...a: unknown[]) => signal(...a),
}));

const { appendUploadedTrack, clearLounge, removeFromLounge, reserveLoungeUpload, syncLounges } =
  await import("./lounge");
const { createLoungeStore } = await import("./lounge-store");
const { dropJukebox, readMusic } = await import("./playback");
const { createPlaybackStore, createRoomQueue } = await import("./playback-store");

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const ROOM = "22222222-2222-4222-8222-222222222222";
const ROOM2 = "33333333-3333-4333-8333-333333333333";
const M1 = "c1111111-1111-4111-8111-111111111111";
const M2 = "c2222222-2222-4222-8222-222222222222";
const T1 = "a1111111-1111-4111-8111-111111111111";
const T2 = "b2222222-2222-4222-8222-222222222222";
const scope = { orgId: ORG } as unknown as OrgScope;

const T0 = Date.UTC(2026, 11, 8, 3, 0, 0);
const WD = "2026-12-08";

let room = { disabled: false, lounge: true, has_jukebox: false };
let tracks: {
  id: string;
  title: string;
  artist: string | null;
  duration_ms: number;
  hidden: boolean;
  uploaded_at?: Date | string;
  uploaded_by_name?: string | null;
  uploaded_by_deactivated?: boolean;
}[];
let members: { id: string; display_name: string }[];
const db = {
  query: async (text: string) => {
    if (/from rooms r/.test(text)) return { rows: [room] };
    if (/from music_tracks/.test(text)) return { rows: tracks };
    if (/from members where/.test(text)) return { rows: members };
    return { rows: [] };
  },
};

const UP = {
  uploaded_at: "2026-03-05T17:30:00Z",
  uploaded_by_name: "An",
  uploaded_by_deactivated: false,
};

let clock = T0;
const mk = () => ({ store: createPlaybackStore(), queue: createRoomQueue(), now: () => clock });
let deps = mk();
let lounge = createLoungeStore();

const it1: LoungeItem = { id: "i1", trackId: T1, memberId: M1, durationMs: 1000, paid: 0 };
const it2: LoungeItem = { id: "i2", trackId: T2, memberId: M2, durationMs: 2000, paid: 0 };
const ITEM = { id: "item-up", paid: 1 };
const seed = (items: LoungeItem[], start = T0, workDate = WD): LoungeState => {
  const s = { workDate, headStartedAtMs: start, items };
  lounge.set(ORG, ROOM, s);
  return s;
};
const read = () => readMusic(db, scope, "user", ROOM, deps, lounge);

beforeEach(() => {
  signal.mockReset();
  clock = T0;
  deps = mk();
  lounge = createLoungeStore();
  room = { disabled: false, lounge: true, has_jukebox: false };
  tracks = [
    { id: T1, title: "One", artist: null, duration_ms: 1000, hidden: false, ...UP },
    { id: T2, title: "Two", artist: "x", duration_ms: 2000, hidden: false, ...UP },
  ];
  members = [
    { id: M1, display_name: "An" },
    { id: M2, display_name: "Binh" },
  ];
});

describe("uploader on queue items", () => {
  it("queue items carry the uploader name, deactivated mark and upload time", async () => {
    tracks = [
      {
        id: T1,
        title: "One",
        artist: null,
        duration_ms: 1000,
        hidden: false,
        uploaded_at: new Date("2026-03-05T17:30:00Z"),
        uploaded_by_name: "Nguyễn Văn Ánh",
        uploaded_by_deactivated: true,
      },
      {
        id: T2,
        title: "Two",
        artist: "x",
        duration_ms: 2000,
        hidden: false,
        uploaded_at: "2026-03-06T01:00:00Z",
        uploaded_by_name: "Binh",
        uploaded_by_deactivated: false,
      },
    ];
    seed([it1, it2]);
    const r = await read();
    expect(r.ok && r.value.queue.map((q) => [q.uploadedBy, q.uploadedAt])).toEqual([
      [{ name: "Nguyễn Văn Ánh", deactivated: true }, "2026-03-05T17:30:00.000Z"],
      [{ name: "Binh", deactivated: false }, "2026-03-06T01:00:00.000Z"],
    ]);
  });

  it("an uploader with no member row reads name null", async () => {
    tracks = tracks.map((t) => ({
      ...t,
      uploaded_at: "2026-03-05T17:30:00Z",
      uploaded_by_name: null,
      uploaded_by_deactivated: false,
    }));
    seed([it1]);
    const r = await read();
    expect(r.ok && r.value.queue[0]).toMatchObject({
      uploadedBy: { name: null, deactivated: false },
    });
  });
});

describe("read of a lounge", () => {
  it("shapes the DTO: source lounge, queue head first, names resolved", async () => {
    seed([it1, it2]);
    const r = await read();
    expect(r.ok && r.value).toMatchObject({
      roomId: ROOM,
      source: "lounge",
      hasJukebox: false,
      status: "playing",
      track: { id: T1, title: "One", artist: null, durationMs: 1000 },
      startedAtMs: T0,
      pausedOffsetMs: null,
      playlist: [],
      serverTimeMs: T0,
    });
    const q = r.ok ? r.value.queue : [];
    expect(q.map((x) => [x.id, x.addedBy.name])).toEqual([
      ["i1", "An"],
      ["i2", "Binh"],
    ]);
    expect(q[0]!.track).toEqual(r.ok && r.value.track);
  });

  it("reading after the head ends shows the next with no signal", async () => {
    seed([it1, it2]);
    clock = T0 + 1500;
    const r = await read();
    expect(r.ok && r.value.track?.id).toBe(T2);
    expect(r.ok && r.value.startedAtMs).toBe(T0 + 1000);
    expect(signal).not.toHaveBeenCalled();
  });

  it("an empty queue is stopped and empty", async () => {
    const r = await read();
    expect(r.ok && r.value).toMatchObject({ status: "stopped", track: null, queue: [] });
    expect(lounge.size()).toBe(0);
  });

  it("drops an item whose track is hidden or whose adder is not active, with one signal", async () => {
    seed([it1, it2]);
    tracks[0]!.hidden = true;
    clock = T0 + 200;
    const r = await read();
    expect(r.ok && r.value.queue.map((x) => x.id)).toEqual(["i2"]);
    expect(r.ok && r.value.startedAtMs).toBe(T0 + 200);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenCalledWith(ORG, ROOM, "music");

    tracks[0]!.hidden = false;
    members = [{ id: M1, display_name: "An" }];
    signal.mockReset();
    const r2 = await read();
    expect(r2.ok && r2.value.queue).toEqual([]);
    expect(lounge.size()).toBe(0);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("on a later work date the queue is empty, the key is gone, one signal", async () => {
    seed([it1], T0, "2026-12-07");
    const r = await read();
    expect(r.ok && r.value.queue).toEqual([]);
    expect(lounge.get(ORG, ROOM)).toBeUndefined();
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("a disabled lounge is stopped and empty and its entry is cleared", async () => {
    seed([it1]);
    room.disabled = true;
    const r = await read();
    expect(r.ok && r.value).toMatchObject({ source: "lounge", status: "stopped", queue: [] });
    expect(lounge.size()).toBe(0);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("a non-lounge room with a stale entry deletes it and reads queue []", async () => {
    seed([it1]);
    room = { disabled: false, lounge: false, has_jukebox: true };
    const r = await read();
    expect(r.ok && r.value).toMatchObject({ source: "jukebox", queue: [] });
    expect(lounge.size()).toBe(0);
  });
});

describe("removeFromLounge", () => {
  const remove = (id: string) => removeFromLounge(db, scope, ROOM, id, deps, lounge);

  it("removing the head skips to the next at now and signals", async () => {
    seed([it1, it2]);
    clock = T0 + 300;
    const r = await remove("i1");
    expect(r.ok && r.value?.queue.map((x) => x.id)).toEqual(["i2"]);
    expect(r.ok && r.value?.startedAtMs).toBe(T0 + 300);
    expect(lounge.get(ORG, ROOM)?.headStartedAtMs).toBe(T0 + 300);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("an unknown item is 200, unchanged, no signal", async () => {
    const s = seed([it1, it2]);
    const r = await remove("nope");
    expect(r.ok && r.value?.queue).toHaveLength(2);
    expect(lounge.get(ORG, ROOM)).toBe(s);
    expect(signal).not.toHaveBeenCalled();
  });

  it("a paid pending item writes one music_refund insert with amount paid; a paid 0 item runs no insert", async () => {
    const inserts: unknown[][] = [];
    const rdb = {
      query: async (text: string, values: unknown[]) => {
        if (/insert into points_ledger/.test(text)) {
          inserts.push(values);
          return { rows: [{ id: 1 }] };
        }
        return db.query(text);
      },
    };
    seed([it1, { ...it2, paid: 3 }]);
    await removeFromLounge(rdb, scope, ROOM, "i2", deps, lounge);
    expect(inserts).toEqual([[ORG, [M2], [3], ["i2"], [T2]]]);
    seed([it1, it2]);
    await removeFromLounge(rdb, scope, ROOM, "i2", deps, lounge);
    expect(inserts).toHaveLength(1);
  });

  it("a failing refund write still removes the item, signals once and logs only { event: lounge_refund_failed }", async () => {
    const fdb = {
      query: async (text: string) => {
        if (/insert into points_ledger/.test(text)) throw new Error("boom");
        return db.query(text);
      },
    };
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    seed([it1, { ...it2, paid: 3 }]);
    const r = await removeFromLounge(fdb, scope, ROOM, "i2", deps, lounge);
    expect(r.ok && r.value?.queue.map((x) => x.id)).toEqual(["i1"]);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(err.mock.calls).toEqual([[JSON.stringify({ event: "lounge_refund_failed" })]]);
    err.mockRestore();
  });

  it("a non-lounge room gives a null value for the caller to answer", async () => {
    room.lounge = false;
    expect(await remove("i1")).toEqual({ ok: true, value: null });
  });

  it("a room that is not visible is 404", async () => {
    const none = { query: async () => ({ rows: [] }) };
    expect(await removeFromLounge(none, scope, ROOM, "i1", deps, lounge)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });
});

describe("clears", () => {
  it("clearLounge signals only when the queue held items", async () => {
    await clearLounge(db, scope, ROOM, deps, lounge);
    expect(signal).not.toHaveBeenCalled();
    seed([it1]);
    await clearLounge(db, scope, ROOM, deps, lounge);
    expect(lounge.size()).toBe(0);
    expect(signal).toHaveBeenCalledTimes(1);
    await clearLounge(db, scope, ROOM, deps, lounge);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("dropJukebox also drops the lounge key", async () => {
    seed([it1]);
    await dropJukebox(db, scope, ROOM, deps, lounge);
    expect(lounge.size()).toBe(0);
    expect(signal).toHaveBeenCalledTimes(1);
  });
});

describe("syncLounges", () => {
  it("removes the hidden track from each of the scope org's queues and no other org's", async () => {
    const s: LoungeState = { workDate: WD, headStartedAtMs: T0, items: [it1, it2] };
    lounge.set(ORG, ROOM, s);
    lounge.set(ORG, ROOM2, s);
    lounge.set(OTHER, ROOM, s);
    tracks = tracks.map((t) => (t.id === T2 ? { ...t, hidden: true } : t));
    await syncLounges(db, scope, T2, deps, lounge);
    expect(lounge.get(ORG, ROOM)?.items.map((x) => x.id)).toEqual(["i1"]);
    expect(lounge.get(ORG, ROOM2)?.items.map((x) => x.id)).toEqual(["i1"]);
    expect(lounge.get(OTHER, ROOM)).toBe(s);
    expect(signal).toHaveBeenCalledTimes(2);
  });

  it("never throws", async () => {
    lounge.set(ORG, ROOM, { workDate: WD, headStartedAtMs: T0, items: [it1] });
    const bad = {
      ...lounge,
      get: () => {
        throw new Error("boom");
      },
    };
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(syncLounges(db, scope, T1, deps, bad as never)).resolves.toBeUndefined();
    err.mockRestore();
  });
});

describe("member upload: reserve and append", () => {
  let presenceRoom: string | null;
  const txDb = {
    query: async (text: string, values: unknown[] = []) =>
      /from presence p/.test(text)
        ? { rows: presenceRoom ? [{ room_id: presenceRoom }] : [] }
        : db.query(text),
    connect: async () => ({
      query: (text: string, values?: unknown[]) => txDb.query(text, values),
      release: () => {},
    }),
  };
  const reserve = (access: "member" | "super_admin" = "member") =>
    reserveLoungeUpload(txDb, scope, "sub", access, "user", ROOM, deps, lounge);
  const TRACK = {
    id: T2,
    title: "Two",
    artist: "x",
    durationMs: 2000,
    uploadedAt: "2026-03-05T17:30:00.000Z",
  };

  beforeEach(() => {
    presenceRoom = ROOM;
    members = [{ id: M1, display_name: "An" }];
  });

  it("reserve: each check-in refusal in order, with no reservation made", async () => {
    room = { ...room, lounge: false };
    expect(await reserve()).toMatchObject({ ok: false, status: 409, code: "not_a_lounge" });
    room = { ...room, lounge: true };
    expect(await reserve("super_admin")).toMatchObject({ status: 422, code: "not_allowed" });
    members = [];
    expect(await reserve()).toMatchObject({ status: 422, code: "not_allowed" });
    members = [{ id: M1, display_name: "An" }];
    presenceRoom = null;
    expect(await reserve()).toMatchObject({ status: 409, code: "not_checked_in" });
    presenceRoom = ROOM2;
    expect(await reserve()).toMatchObject({ status: 422, code: "not_checked_in_here" });
    expect(lounge.reserved(ORG, ROOM)).toEqual([]);
  });

  it("reserve: 10 own pending is queue_limit, 50 pending is queue_full, a reservation counts like an item", async () => {
    const mk = (n: number, m: string): LoungeItem[] =>
      Array.from({ length: n }, (_, i) => ({
        id: `i${m}${i}`,
        trackId: `t${m}${i}`,
        memberId: m,
        durationMs: 600_000,
        paid: 0,
      }));
    const seedFull = (items: LoungeItem[]) => {
      tracks = items.map((x) => ({
        id: x.trackId,
        title: "t",
        artist: null,
        duration_ms: 1,
        hidden: false,
        ...UP,
      }));
      members = [
        { id: M1, display_name: "An" },
        { id: "x", display_name: "X" },
      ];
      seed(items);
    };
    seedFull(mk(10, M1));
    expect(await reserve()).toMatchObject({ status: 409, code: "queue_limit" });
    seedFull(mk(50, "x"));
    expect(await reserve()).toMatchObject({ status: 409, code: "queue_full" });
    seedFull(mk(9, M1));
    const a = await reserve();
    expect(a.ok).toBe(true);
    expect(await reserve()).toMatchObject({ status: 409, code: "queue_limit" });
    if (a.ok) a.value.release();
    expect((await reserve()).ok).toBe(true);
  });

  it("append: releases the reservation, appends last with the member id, one signal, returns the DTO", async () => {
    seed([it1]);
    const r = await reserve();
    if (!r.ok) throw new Error("reserve");
    expect(lounge.reserved(ORG, ROOM)).toEqual([M1]);
    const a = await appendUploadedTrack(txDb, scope, ROOM, r.value, TRACK, ITEM, deps, lounge);
    expect(lounge.reserved(ORG, ROOM)).toEqual([]);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(
      a.ok && a.value.state?.queue.map((x) => [x.track.id, x.addedBy.memberId, x.addedBy.name]),
    ).toEqual([
      [T1, M1, "An"],
      [T2, M1, "An"],
    ]);
    expect(lounge.get(ORG, ROOM)?.items.at(-1)).toMatchObject({ trackId: T2, memberId: M1 });
  });

  it("the appended upload item carries the member as uploader and the track's uploadedAt", async () => {
    seed([it1]);
    const r = await reserve();
    if (!r.ok) throw new Error("reserve");
    const a = await appendUploadedTrack(txDb, scope, ROOM, r.value, TRACK, ITEM, deps, lounge);
    const last = a.ok ? a.value.state?.queue.at(-1) : undefined;
    expect(last).toMatchObject({
      uploadedBy: { name: "An", deactivated: false },
      uploadedAt: "2026-03-05T17:30:00.000Z",
    });
    expect(last?.track).toEqual({ id: T2, title: "Two", artist: "x", durationMs: 2000 });
  });

  it("append after a UTC+7 day end: a new state with today's work date, the item plays at now", async () => {
    seed([it1], T0, "2026-12-07");
    const r = await reserve();
    if (!r.ok) throw new Error("reserve");
    const a = await appendUploadedTrack(txDb, scope, ROOM, r.value, TRACK, ITEM, deps, lounge);
    expect(a.ok && a.value.state?.queue.map((x) => x.track.id)).toEqual([T2]);
    expect(lounge.get(ORG, ROOM)).toMatchObject({ workDate: WD, headStartedAtMs: T0 });
  });

  it("append not queued (not a lounge, 404) returns queued false with no store write", async () => {
    const r = await reserve();
    if (!r.ok) throw new Error("reserve");
    room = { ...room, lounge: false };
    const a = await appendUploadedTrack(txDb, scope, ROOM, r.value, TRACK, ITEM, deps, lounge);
    expect(a).toEqual({ ok: true, value: { queued: false, state: null } });
    expect(lounge.get(ORG, ROOM)).toBeUndefined();
    room = { disabled: false, lounge: true, has_jukebox: false };
  });

  it("append keeps the item id and paid; the queued item carries them", async () => {
    seed([it1]);
    const r = await reserve();
    if (!r.ok) throw new Error("reserve");
    const a = await appendUploadedTrack(txDb, scope, ROOM, r.value, TRACK, ITEM, deps, lounge);
    expect(a.ok && a.value.queued).toBe(true);
    expect(lounge.get(ORG, ROOM)?.items.at(-1)).toMatchObject({ id: ITEM.id, paid: 1 });
  });

  it("append in a room no longer a lounge, or disabled: queued false, no queue write, reservation released", async () => {
    for (const next of [{ lounge: false }, { disabled: true }]) {
      const r = await reserve();
      if (!r.ok) throw new Error("reserve");
      room = { ...room, ...next };
      const a = await appendUploadedTrack(txDb, scope, ROOM, r.value, TRACK, ITEM, deps, lounge);
      expect(a).toEqual({ ok: true, value: { queued: false, state: null } });
      expect(lounge.get(ORG, ROOM)).toBeUndefined();
      expect(lounge.reserved(ORG, ROOM)).toEqual([]);
      room = { disabled: false, lounge: true, has_jukebox: false };
    }
    expect(signal).not.toHaveBeenCalled();
  });
});
