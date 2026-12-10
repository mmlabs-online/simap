import { describe, expect, it, vi } from "vitest";
import type { LoungeItemDto, MusicStateDto } from "@/lib/music/types";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";
import type { LoungeApi } from "./lounge-api";
import { createLoungeActions, type LoungeUi } from "./lounge-actions";

const copy = musicCopy.lounge;
const item = (n: string): LoungeItemDto => ({
  id: `i${n}`,
  track: { id: `t${n}`, title: `T-${n}`, artist: null, durationMs: 1000 },
  addedBy: { memberId: "m", name: "M" },
});
const st = (ids: string[]): MusicStateDto => ({
  roomId: "r1",
  source: "lounge",
  hasJukebox: false,
  status: "playing",
  track: item(ids[0] ?? "x").track,
  startedAtMs: 1,
  pausedOffsetMs: null,
  serverTimeMs: 2,
  playlist: [],
  queue: ids.map(item),
});

function setup(result: { ok: boolean; code?: string } = { ok: true }) {
  let gate: (() => void) | null = null;
  const calls = vi.fn(async (..._a: unknown[]) => result);
  const hold = { on: false, skipped: true };
  const api = {
    add: async (...a: unknown[]) => {
      if (hold.on) await new Promise<void>((r) => (gate = r));
      return calls("add", ...a);
    },
    remove: async (...a: unknown[]) => {
      if (hold.on) await new Promise<void>((r) => (gate = r));
      return calls("remove", ...a);
    },
    skip: async (...a: unknown[]) => {
      if (hold.on) await new Promise<void>((r) => (gate = r));
      const r = await calls("skip", ...a);
      return r.ok ? { ok: true, value: { state: null, skipped: hold.skipped } } : r;
    },
  } as unknown as LoungeApi;
  const ui: Partial<LoungeUi>[] = [];
  const refresh = vi.fn();
  const reloadLibrary = vi.fn();
  const refreshPresence = vi.fn();
  const reloadCost = vi.fn();
  let n = 0;
  const actions = createLoungeActions({
    api,
    removeTrack: async (id) => {
      if (hold.on) await new Promise<void>((r) => (gate = r));
      return calls("removeTrack", id) as Promise<{ ok: true } | { ok: false; code: string }>;
    },
    refresh,
    reloadLibrary,
    refreshPresence,
    reloadCost,
    newId: () => `id-${++n}`,
    set: (p) => ui.push(p),
  });
  return {
    actions,
    calls,
    ui,
    refresh,
    reloadLibrary,
    refreshPresence,
    reloadCost,
    hold,
    release: () => gate?.(),
  };
}
const track = { id: "t9", title: "Nine" };

describe("lounge actions: add", () => {
  it("calls the api with room and track, announces, then refreshes", async () => {
    const s = setup();
    await s.actions.add("r1", track, null);
    expect(s.calls.mock.calls).toEqual([
      ["add", "r1", "t9", { requestId: "id-1", expectedPrice: null }],
    ]);
    expect(s.ui.at(-1)).toMatchObject({ busy: false, error: null, announce: copy.added("Nine") });
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  const cases: [string, string][] = [
    ["queue_limit", apiErrorMessage("queue_limit")],
    ["already_queued", apiErrorMessage("already_queued")],
    ["queue_full", apiErrorMessage("queue_full")],
    ["not_a_lounge", apiErrorMessage("not_a_lounge")],
    ["not_checked_in", copy.errors.not_checked_in!],
    ["not_checked_in_here", copy.errors.not_checked_in_here!],
    ["track_hidden", copy.errors.track_hidden!],
    ["not_found", copy.errors.not_found!],
    ["not_allowed", copy.addNotAllowed],
    ["something_new", apiErrorMessage("something_new")],
  ];
  it.each(cases)("maps %s to its text and still refreshes", async (code, text) => {
    const s = setup({ ok: false, code });
    await s.actions.add("r1", track, null);
    expect(s.ui.at(-1)).toEqual({ busy: false, error: text });
    expect(text).not.toBe("");
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it("track_hidden and not_found reload the library", async () => {
    for (const code of ["track_hidden", "not_found"]) {
      const s = setup({ ok: false, code });
      await s.actions.add("r1", track, null);
      expect(s.reloadLibrary).toHaveBeenCalledTimes(1);
      expect(s.refreshPresence).not.toHaveBeenCalled();
    }
  });

  it("not_checked_in and not_checked_in_here refresh the presence", async () => {
    for (const code of ["not_checked_in", "not_checked_in_here"]) {
      const s = setup({ ok: false, code });
      await s.actions.add("r1", track, null);
      expect(s.refreshPresence).toHaveBeenCalledTimes(1);
      expect(s.reloadLibrary).not.toHaveBeenCalled();
    }
  });

  it("a second call while busy makes no api call; busy clears afterwards", async () => {
    const s = setup();
    s.hold.on = true;
    const first = s.actions.add("r1", track, null);
    await s.actions.add("r1", { id: "t8", title: "Eight" }, null);
    await s.actions.remove("r1", st(["1"]), "i1");
    s.hold.on = false;
    s.release();
    await first;
    expect(s.calls).toHaveBeenCalledTimes(1);
    expect(s.ui.at(-1)).toMatchObject({ busy: false });
    await s.actions.add("r1", track, null);
    expect(s.calls).toHaveBeenCalledTimes(2);
  });
});

describe("lounge actions: deleteOwn", () => {
  it("deleteOwn: success announces, reloads the library and refreshes the state", async () => {
    const s = setup();
    await s.actions.deleteOwn(track, ["t8", "t9"]);
    expect(s.calls.mock.calls).toEqual([["removeTrack", "t9"]]);
    expect(s.ui.at(-1)).toMatchObject({
      busy: false,
      error: null,
      announce: copy.deleted("Nine"),
      ownFocus: { removed: "t9", next: "t8" },
    });
    expect(s.reloadLibrary).toHaveBeenCalledTimes(1);
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it("deleteOwn: not_allowed shows the own-upload copy; not_found reloads and shows the gone copy", async () => {
    const a = setup({ ok: false, code: "not_allowed" });
    await a.actions.deleteOwn(track, ["t9"]);
    expect(a.ui.at(-1)).toEqual({ busy: false, error: copy.deleteNotAllowed });
    expect(a.reloadLibrary).not.toHaveBeenCalled();
    const b = setup({ ok: false, code: "not_found" });
    await b.actions.deleteOwn(track, ["t9"]);
    expect(b.ui.at(-1)).toEqual({ busy: false, error: copy.errors.not_found });
    expect(b.reloadLibrary).toHaveBeenCalledTimes(1);
    expect(b.refresh).toHaveBeenCalledTimes(1);
  });

  it("deleteOwn while busy does nothing", async () => {
    const s = setup();
    s.hold.on = true;
    const first = s.actions.deleteOwn(track, ["t9"]);
    await s.actions.deleteOwn({ id: "t8", title: "Eight" }, ["t8"]);
    s.hold.on = false;
    s.release();
    await first;
    expect(s.calls).toHaveBeenCalledTimes(1);
  });
});

describe("lounge actions: remove", () => {
  it("calls the api with the item id and asks for focus on the next item", async () => {
    const s = setup();
    await s.actions.remove("r1", st(["1", "2", "3"]), "i2");
    expect(s.calls.mock.calls).toEqual([["remove", "r1", "i2"]]);
    expect(s.ui.at(-1)).toMatchObject({
      announce: copy.removed("T-2"),
      focus: { removed: "i2", next: "i3" },
    });
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it("focus falls back to the previous item, then to the heading", async () => {
    const a = setup();
    await a.actions.remove("r1", st(["1", "2"]), "i2");
    expect(a.ui.at(-1)?.focus).toEqual({ removed: "i2", next: "i1" });
    const b = setup();
    await b.actions.remove("r1", st(["1"]), "i1");
    expect(b.ui.at(-1)?.focus).toEqual({ removed: "i1", next: null });
  });

  it("not_allowed shows the remove text and sets no focus", async () => {
    const s = setup({ ok: false, code: "not_allowed" });
    await s.actions.remove("r1", st(["1", "2"]), "i1");
    expect(s.ui.at(-1)).toEqual({ busy: false, error: copy.removeNotAllowed });
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("lounge actions: prices", () => {
  const priced = (code: string) => setup({ ok: false, code });

  it("add passes the price and reloads the cost after a success", async () => {
    const s = setup();
    await s.actions.add("r1", track, 1);
    expect(s.calls.mock.calls[0]).toEqual([
      "add",
      "r1",
      "t9",
      { requestId: "id-1", expectedPrice: 1 },
    ]);
    expect(s.reloadCost).toHaveBeenCalledTimes(1);
  });

  it("add reuses the request id after an unknown outcome and mints a new one after a refusal, a success or another track", async () => {
    const ids = async (
      results: { ok: boolean; code?: string }[],
      tracks = [track, track, track],
    ) => {
      const out: unknown[] = [];
      const s = setup();
      for (const [i, r] of results.entries()) {
        s.calls.mockResolvedValueOnce(r);
        await s.actions.add("r1", tracks[i]!, null);
        out.push((s.calls.mock.calls[i]![3] as { requestId: string }).requestId);
      }
      return out;
    };
    expect(await ids([{ ok: false, code: "unavailable" }, { ok: true }])).toEqual(["id-1", "id-1"]);
    expect(await ids([{ ok: false, code: "queue_full" }, { ok: true }])).toEqual(["id-1", "id-2"]);
    expect(await ids([{ ok: true }, { ok: true }])).toEqual(["id-1", "id-2"]);
    expect(
      await ids([{ ok: false, code: "internal" }, { ok: true }], [track, { id: "t8", title: "E" }]),
    ).toEqual(["id-1", "id-2"]);
  });

  it("price_changed and not_enough_points show the lounge text and reload the cost", async () => {
    for (const code of ["price_changed", "not_enough_points"]) {
      const s = priced(code);
      await s.actions.add("r1", track, 1);
      expect(s.ui.at(-1)).toEqual({ busy: false, error: copy.errors[code] });
      expect(s.reloadCost).toHaveBeenCalledTimes(1);
    }
  });

  it("an unknown outcome reloads the cost; another refusal does not", async () => {
    const a = priced("unavailable");
    await a.actions.add("r1", track, 1);
    expect(a.reloadCost).toHaveBeenCalledTimes(1);
    const b = priced("queue_full");
    await b.actions.add("r1", track, 1);
    expect(b.reloadCost).not.toHaveBeenCalled();
  });

  it("skip: own with points off sends {} and announces; another's sends the price, 0 included; both ask for the heading", async () => {
    const own = setup();
    await own.actions.skip("r1", { id: "i1", title: "One" }, { own: true, expectedPrice: null });
    expect(own.calls.mock.calls).toEqual([["skip", "r1", "i1", {}]]);
    expect(own.ui.at(-1)).toMatchObject({
      announce: copy.skipped("One"),
      focus: { removed: "i1", next: null },
    });
    const other = setup();
    await other.actions.skip("r1", { id: "i1", title: "One" }, { own: false, expectedPrice: 2 });
    expect(other.calls.mock.calls).toEqual([["skip", "r1", "i1", { expectedPrice: 2 }]]);
    expect(other.reloadCost).toHaveBeenCalledTimes(1);
    expect(other.refresh).toHaveBeenCalledTimes(1);
  });

  it("skip: another's free item sends expectedPrice 0; own with points on sends its price", async () => {
    const free = setup();
    await free.actions.skip("r1", { id: "i1", title: "One" }, { own: false, expectedPrice: 0 });
    expect(free.calls.mock.calls).toEqual([["skip", "r1", "i1", { expectedPrice: 0 }]]);
    const own = setup();
    await own.actions.skip("r1", { id: "i1", title: "One" }, { own: true, expectedPrice: 2 });
    expect(own.calls.mock.calls).toEqual([["skip", "r1", "i1", { expectedPrice: 2 }]]);
  });

  it("skip: skipped false announces the stale text", async () => {
    const s = setup();
    s.hold.skipped = false;
    await s.actions.skip("r1", { id: "i1", title: "One" }, { own: false, expectedPrice: 2 });
    expect(s.ui.at(-1)).toMatchObject({
      announce: copy.skipStale,
      focus: { removed: "i1", next: null },
    });
  });

  it("skip: not_allowed shows its text and reloads the cost; cost codes reload; busy does nothing", async () => {
    const a = priced("not_allowed");
    await a.actions.skip("r1", { id: "i1", title: "One" }, { own: false, expectedPrice: 2 });
    expect(a.ui.at(-1)).toEqual({ busy: false, error: copy.skipNotAllowed });
    expect(a.reloadCost).toHaveBeenCalledTimes(1);
    for (const code of ["price_changed", "not_enough_points"]) {
      const s = priced(code);
      await s.actions.skip("r1", { id: "i1", title: "One" }, { own: false, expectedPrice: 2 });
      expect(s.ui.at(-1)).toEqual({ busy: false, error: copy.errors[code] });
      expect(s.reloadCost).toHaveBeenCalledTimes(1);
    }
    const b = setup();
    b.hold.on = true;
    const first = b.actions.skip(
      "r1",
      { id: "i1", title: "One" },
      { own: true, expectedPrice: null },
    );
    await b.actions.skip("r1", { id: "i1", title: "One" }, { own: true, expectedPrice: null });
    b.hold.on = false;
    b.release();
    await first;
    expect(b.calls).toHaveBeenCalledTimes(1);
  });
});
