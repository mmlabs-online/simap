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
  const hold = { on: false };
  const api = {
    add: async (...a: unknown[]) => {
      if (hold.on) await new Promise<void>((r) => (gate = r));
      return calls("add", ...a);
    },
    remove: async (...a: unknown[]) => {
      if (hold.on) await new Promise<void>((r) => (gate = r));
      return calls("remove", ...a);
    },
  } as unknown as LoungeApi;
  const ui: Partial<LoungeUi>[] = [];
  const refresh = vi.fn();
  const reloadLibrary = vi.fn();
  const refreshPresence = vi.fn();
  const actions = createLoungeActions({
    api,
    removeTrack: async (id) => {
      if (hold.on) await new Promise<void>((r) => (gate = r));
      return calls("removeTrack", id) as Promise<{ ok: true } | { ok: false; code: string }>;
    },
    refresh,
    reloadLibrary,
    refreshPresence,
    set: (p) => ui.push(p),
  });
  return {
    actions,
    calls,
    ui,
    refresh,
    reloadLibrary,
    refreshPresence,
    hold,
    release: () => gate?.(),
  };
}
const track = { id: "t9", title: "Nine" };

describe("lounge actions: add", () => {
  it("calls the api with room and track, announces, then refreshes", async () => {
    const s = setup();
    await s.actions.add("r1", track);
    expect(s.calls.mock.calls).toEqual([["add", "r1", "t9"]]);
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
    await s.actions.add("r1", track);
    expect(s.ui.at(-1)).toEqual({ busy: false, error: text });
    expect(text).not.toBe("");
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it("track_hidden and not_found reload the library", async () => {
    for (const code of ["track_hidden", "not_found"]) {
      const s = setup({ ok: false, code });
      await s.actions.add("r1", track);
      expect(s.reloadLibrary).toHaveBeenCalledTimes(1);
      expect(s.refreshPresence).not.toHaveBeenCalled();
    }
  });

  it("not_checked_in and not_checked_in_here refresh the presence", async () => {
    for (const code of ["not_checked_in", "not_checked_in_here"]) {
      const s = setup({ ok: false, code });
      await s.actions.add("r1", track);
      expect(s.refreshPresence).toHaveBeenCalledTimes(1);
      expect(s.reloadLibrary).not.toHaveBeenCalled();
    }
  });

  it("a second call while busy makes no api call; busy clears afterwards", async () => {
    const s = setup();
    s.hold.on = true;
    const first = s.actions.add("r1", track);
    await s.actions.add("r1", { id: "t8", title: "Eight" });
    await s.actions.remove("r1", st(["1"]), "i1");
    s.hold.on = false;
    s.release();
    await first;
    expect(s.calls).toHaveBeenCalledTimes(1);
    expect(s.ui.at(-1)).toMatchObject({ busy: false });
    await s.actions.add("r1", track);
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
