import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";

const signal = vi.fn();
vi.mock("@/server/realtime", () => ({
  signalRoomLocal: (...a: unknown[]) => signal(...a),
}));

const { controlJukebox, dropJukebox, readMusic, setLoungeMark, stopJukebox, syncJukeboxes } =
  await import("./playback");
const { createLoungeStore } = await import("./lounge-store");
const { createPlaybackStore, createRoomQueue } = await import("./playback-store");

const ORG = "11111111-1111-4111-8111-111111111111";
const ROOM = "22222222-2222-4222-8222-222222222222";
const scope = { orgId: ORG } as unknown as OrgScope;
const T1 = "a1111111-1111-4111-8111-111111111111";
const T2 = "b2222222-2222-4222-8222-222222222222";

let facts = { disabled: false, has_jukebox: true };
let tracks = [
  { id: T1, title: "One", artist: null, duration_ms: 1000 },
  { id: T2, title: "Two", artist: "x", duration_ms: 2000 },
];
const calls: unknown[][] = [];
const db = {
  query: async (text: string, values: unknown[]) => {
    calls.push(values);
    if (/from rooms r/.test(text)) return { rows: [facts] };
    return { rows: tracks };
  },
};

let clock = 0;
const mk = () => ({ store: createPlaybackStore(), queue: createRoomQueue(), now: () => clock });
let deps = mk();

beforeEach(() => {
  signal.mockReset();
  calls.length = 0;
  clock = 10_000;
  deps = mk();
  facts = { disabled: false, has_jukebox: true };
  tracks = [
    { id: T1, title: "One", artist: null, duration_ms: 1000 },
    { id: T2, title: "Two", artist: "x", duration_ms: 2000 },
  ];
});

const play = () => controlJukebox(db, scope, ROOM, { kind: "play" }, deps);

describe("signals", () => {
  it("one music signal per changing control, none for a no-op", async () => {
    expect((await play()).ok).toBe(true);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenCalledWith(ORG, ROOM, "music");
    await play();
    await controlJukebox(db, scope, ROOM, { kind: "skip", trackId: T2 }, deps);
    expect(signal).toHaveBeenCalledTimes(1);
    await controlJukebox(db, scope, ROOM, { kind: "pause" }, deps);
    expect(signal).toHaveBeenCalledTimes(2);
    await controlJukebox(db, scope, ROOM, { kind: "pause" }, deps);
    expect(signal).toHaveBeenCalledTimes(2);
  });

  it("a read that only advances sends none; one whose backstop stops sends one", async () => {
    await play();
    signal.mockReset();
    clock += 1500;
    const r = await readMusic(db, scope, "user", ROOM, deps);
    expect(r.ok && r.value.track?.id).toBe(T2);
    expect(signal).not.toHaveBeenCalled();
    facts = { disabled: true, has_jukebox: true };
    const s = await readMusic(db, scope, "admin", ROOM, deps);
    expect(s.ok && s.value.status).toBe("stopped");
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("refusals send nothing and change nothing", async () => {
    facts = { disabled: false, has_jukebox: false };
    expect(await play()).toMatchObject({ status: 409, code: "no_jukebox" });
    facts = { disabled: true, has_jukebox: true };
    expect(await play()).toMatchObject({ status: 422, code: "room_disabled" });
    facts = { disabled: false, has_jukebox: true };
    tracks = [];
    expect(await play()).toMatchObject({ status: 409, code: "playlist_empty" });
    expect(signal).not.toHaveBeenCalled();
    expect(deps.store.size()).toBe(0);
  });

  it("stopJukebox signals only when active and keeps the resume track; dropJukebox removes the key", async () => {
    await stopJukebox(ORG, ROOM, deps);
    expect(signal).not.toHaveBeenCalled();
    await play();
    signal.mockReset();
    await stopJukebox(ORG, ROOM, deps);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(deps.store.get(ORG, ROOM)).toEqual({ status: "stopped", resumeTrackId: T1 });
    await stopJukebox(ORG, ROOM, deps);
    expect(signal).toHaveBeenCalledTimes(1);
    await dropJukebox(db, scope, ROOM, deps);
    expect(deps.store.size()).toBe(0);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("setLoungeMark(true) stops a playing jukebox, keeps the resume entry, signals once", async () => {
    const lounge = createLoungeStore();
    await play();
    signal.mockReset();
    await setLoungeMark(db, scope, ROOM, true, deps, lounge);
    expect(deps.store.get(ORG, ROOM)).toEqual({ status: "stopped", resumeTrackId: T1 });
    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenCalledWith(ORG, ROOM, "music");
  });

  it("setLoungeMark(true) with nothing stored still signals once and writes nothing", async () => {
    await setLoungeMark(db, scope, ROOM, true, deps, createLoungeStore());
    expect(deps.store.size()).toBe(0);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("setLoungeMark(false) clears the queue, signals once, leaves the jukebox state alone", async () => {
    const lounge = createLoungeStore();
    await play();
    await stopJukebox(ORG, ROOM, deps);
    const stored = deps.store.get(ORG, ROOM);
    signal.mockReset();
    await setLoungeMark(db, scope, ROOM, false, deps, lounge);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(deps.store.get(ORG, ROOM)).toEqual(stored);
  });

  it("setLoungeMark(false) with a queued item clears it and signals exactly once", async () => {
    const lounge = createLoungeStore();
    lounge.set(ORG, ROOM, {
      workDate: "1970-01-01",
      headStartedAtMs: 0,
      items: [{ id: "i1", trackId: T1, memberId: "m1", durationMs: 1000, paid: 0 }],
    });
    signal.mockReset();
    await setLoungeMark(db, scope, ROOM, false, deps, lounge);
    expect(lounge.size()).toBe(0);
    expect(signal).toHaveBeenCalledTimes(1);
  });

  it("syncJukeboxes moves a playing source on once and swallows failures", async () => {
    await play();
    signal.mockReset();
    tracks = [tracks[1]!];
    await syncJukeboxes(db, scope, [ROOM], deps);
    expect(signal).toHaveBeenCalledTimes(1);
    expect(deps.store.get(ORG, ROOM)).toMatchObject({ status: "playing", trackId: T2 });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = {
      query: async () => {
        throw new Error("boom");
      },
    };
    await expect(syncJukeboxes(bad, scope, [ROOM], deps)).resolves.toBeUndefined();
    expect(err).toHaveBeenCalledWith(JSON.stringify({ event: "jukebox_sync_failed" }));
    err.mockRestore();
  });
});

describe("R6", () => {
  it("every db.query has the org id as $1", async () => {
    await play();
    await readMusic(db, scope, "user", ROOM, deps);
    expect(calls.length).toBeGreaterThan(0);
    for (const v of calls) expect(v[0]).toBe(ORG);
  });
});
