import { describe, expect, it, vi } from "vitest";
import type { MusicStateDto } from "@/lib/music/types";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";
import type { JukeboxApi } from "./jukebox-api";
import { createMusicPanelActions, type PanelUi } from "./music-panel-actions";

const tr = (id: string) => ({ id, title: `T-${id}`, artist: null, durationMs: 1000 });
const st = (over: Partial<MusicStateDto> = {}): MusicStateDto => ({
  roomId: "r1",
  source: "jukebox",
  hasJukebox: true,
  status: "playing",
  track: tr("a"),
  startedAtMs: 1,
  pausedOffsetMs: null,
  serverTimeMs: 2,
  playlist: [tr("a"), tr("b"), tr("c")],
  queue: [],
  ...over,
});
const OK = { ok: true as const, value: st() };

function setup(result: { ok: boolean; code?: string } = OK) {
  const calls = vi.fn(async (..._a: unknown[]) => result);
  const api = {
    play: (...a: unknown[]) => calls("play", ...a),
    pause: (...a: unknown[]) => calls("pause", ...a),
    skip: (...a: unknown[]) => calls("skip", ...a),
    pick: (...a: unknown[]) => calls("pick", ...a),
    add: (...a: unknown[]) => calls("add", ...a),
    remove: (...a: unknown[]) => calls("remove", ...a),
    reorder: (...a: unknown[]) => calls("reorder", ...a),
  } as unknown as JukeboxApi;
  const ui: Partial<PanelUi>[] = [];
  const refresh = vi.fn();
  const reloadLibrary = vi.fn();
  const actions = createMusicPanelActions({
    api,
    roomId: "r1",
    refresh,
    reloadLibrary,
    set: (p) => ui.push(p),
  });
  return { actions, calls, ui, refresh, reloadLibrary };
}

describe("music panel actions", () => {
  it("skip and pick send the track of the state given at call time", async () => {
    const s = setup();
    await s.actions.skip(st({ track: tr("x") }));
    await s.actions.pick(st({ track: tr("y") }), "z");
    await s.actions.pick(st({ status: "stopped", track: null }), "z");
    expect(s.calls.mock.calls).toEqual([
      ["skip", "r1", "x"],
      ["pick", "r1", "y", "z"],
      ["pick", "r1", null, "z"],
    ]);
  });

  it("toggle pauses while playing and plays otherwise", async () => {
    const s = setup();
    await s.actions.toggle(st());
    await s.actions.toggle(st({ status: "paused" }));
    expect(s.calls.mock.calls.map((c) => c[0])).toEqual(["pause", "play"]);
  });

  it("ignores a second action while busy, and clears busy after success and failure", async () => {
    const s = setup();
    const first = s.actions.toggle(st());
    await s.actions.skip(st());
    await first;
    expect(s.calls).toHaveBeenCalledTimes(1);
    await s.actions.skip(st());
    expect(s.calls).toHaveBeenCalledTimes(2);
    const f = setup({ ok: false, code: "internal" });
    await f.actions.toggle(st());
    await f.actions.toggle(st());
    expect(f.calls).toHaveBeenCalledTimes(2);
    expect(f.ui.at(-1)?.busy).toBe(false);
  });

  it("refreshes after every call, success or failure", async () => {
    const ok = setup();
    await ok.actions.toggle(st());
    expect(ok.refresh).toHaveBeenCalledTimes(1);
    const bad = setup({ ok: false, code: "playlist_changed" });
    await bad.actions.remove(st(), "a");
    expect(bad.refresh).toHaveBeenCalledTimes(1);
  });

  it("maps codes to panel copy and falls back to apiErrorMessage", async () => {
    for (const code of Object.keys(musicCopy.panel.errors)) {
      const s = setup({ ok: false, code });
      await s.actions.toggle(st());
      expect(s.ui.at(-1)?.error).toBe(musicCopy.panel.errors[code]);
    }
    const u = setup({ ok: false, code: "weird" });
    await u.actions.toggle(st());
    expect(u.ui.at(-1)?.error).toBe(apiErrorMessage("weird"));
  });

  it("a duplicate add makes no call and sets the notice", async () => {
    const s = setup();
    await s.actions.add(st(), "b");
    expect(s.calls).not.toHaveBeenCalled();
    expect(s.ui.at(-1)?.notice).toBe(musicCopy.panel.alreadyInPlaylist);
    await s.actions.add(st(), "new");
    expect(s.calls.mock.calls[0]).toEqual(["add", "r1", "new"]);
  });

  it("track_hidden reloads the library", async () => {
    const s = setup({ ok: false, code: "track_hidden" });
    await s.actions.add(st(), "h");
    expect(s.reloadLibrary).toHaveBeenCalledTimes(1);
  });

  it("reorder sends the moved ids and announces the move on success", async () => {
    const s = setup();
    await s.actions.move(st(), 0, 1);
    expect(s.calls.mock.calls[0]).toEqual(["reorder", "r1", ["b", "a", "c"]]);
    expect(s.ui.at(-1)?.announce).toBe(musicCopy.panel.moved("T-a", 2, 3));
    await s.actions.move(st(), 0, -1);
    await s.actions.move(st(), 2, 1);
    expect(s.calls).toHaveBeenCalledTimes(1);
  });
});
