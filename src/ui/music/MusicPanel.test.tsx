import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MUSIC_LIMITS, type JukeboxTrackDto, type MusicStateDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import { MusicPanelView, type MusicPanelViewProps } from "./MusicPanel";

const copy = musicCopy.panel;
const tr = (id: string, artist: string | null = `Art ${id}`): JukeboxTrackDto => ({
  id,
  title: `Song ${id}`,
  artist,
  durationMs: 1000,
});
const st = (over: Partial<MusicStateDto> = {}): MusicStateDto => ({
  roomId: "r",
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
const noop = () => {};
const props = (over: Partial<MusicPanelViewProps> = {}): MusicPanelViewProps => ({
  open: true,
  state: st(),
  isAdmin: false,
  busy: false,
  error: null,
  notice: null,
  announce: "",
  onClose: noop,
  onToggle: noop,
  onSkip: noop,
  onPick: noop,
  onRemove: noop,
  onMove: noop,
  add: {
    open: false,
    onToggle: noop,
    status: "idle",
    tracks: [],
    query: "",
    onQuery: noop,
    onAdd: noop,
    onRetry: noop,
  },
  ...over,
});
const render = (over: Partial<MusicPanelViewProps> = {}) =>
  renderToStaticMarkup(<MusicPanelView {...props(over)} />);

describe("MusicPanelView", () => {
  it("renders nothing when closed and labels the dialog when open", () => {
    expect(render({ open: false })).toBe("");
    expect(render()).toMatch(/<dialog[^>]*aria-labelledby=/);
  });

  it("shows title, artist and a text status", () => {
    const html = render();
    expect(html).toContain("Song a");
    expect(html).toContain("Art a");
    expect(html).toContain(copy.status.playing);
    expect(render({ state: st({ status: "paused" }) })).toContain(copy.status.paused);
    const stopped = render({ state: st({ status: "stopped", track: null }) });
    expect(stopped).toContain(copy.status.stopped);
    expect(stopped).toContain(copy.nothingPlaying);
    expect(render({ state: st({ track: tr("a", null) }) })).toContain(musicCopy.list.noArtist);
  });

  it("lists the playlist in order with aria-current on the current entry", () => {
    const html = render();
    expect(html).toContain("<ol");
    expect(html.indexOf("Song b")).toBeGreaterThan(html.indexOf("Song a", html.indexOf("<ol")));
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("shows the loading and empty-playlist states", () => {
    expect(render({ state: null })).toContain(copy.loading);
    expect(render({ state: st({ playlist: [] }) })).toContain(copy.emptyPlaylist);
  });

  it("User and Manager markup has no control buttons and no picker", () => {
    const html = render({ isAdmin: false });
    expect(html).not.toContain(copy.pause);
    expect(html).not.toContain(copy.skip);
    expect(html).not.toContain(copy.addOpen);
    expect(html).not.toContain("data-remove-track");
    expect(html).not.toContain("Move Song");
  });

  it("Admin markup has the toggle, skip and per-row actions", () => {
    const html = render({ isAdmin: true });
    expect(html).toContain(`>${copy.pause}<`);
    expect(html).toContain(`>${copy.skip}<`);
    expect(html).toContain(`>${copy.addOpen}<`);
    expect(html).toContain(copy.remove("Song b"));
    expect(html).toContain(copy.moveUp("Song b", 2, 3));
    expect(html).toContain(copy.moveDown("Song b", 2, 3));
    expect(html).toContain(copy.playNow("Song b"));
    expect(html).not.toContain(copy.playNow("Song a"));
    expect(html).toContain(copy.count(3, MUSIC_LIMITS.playlistMax));
    expect(render({ isAdmin: true, state: st({ status: "paused" }) })).toContain(`>${copy.play}<`);
  });

  it("edge Move buttons are aria-disabled, inner ones are not", () => {
    const html = render({ isAdmin: true });
    const tag = (label: string) =>
      html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))![0];
    expect(tag(copy.moveUp("Song a", 1, 3))).toContain('aria-disabled="true"');
    expect(tag(copy.moveDown("Song c", 3, 3))).toContain('aria-disabled="true"');
    expect(tag(copy.moveUp("Song b", 2, 3))).not.toContain("aria-disabled");
  });

  it("renders the error in role=alert and the announcement in a polite live region", () => {
    const html = render({ error: "Boom", announce: "Moved it" });
    expect(html).toMatch(/role="alert"[^>]*>Boom/);
    expect(html).toMatch(/aria-live="polite"[^>]*>Moved it/);
  });

  it("with 100 entries Add is blocked with the full note", () => {
    const playlist = Array.from({ length: MUSIC_LIMITS.playlistMax }, (_, i) => tr(`t${i}`));
    const html = render({
      isAdmin: true,
      state: st({ playlist, track: playlist[0]! }),
      add: {
        ...props().add,
        open: true,
        status: "ready",
        tracks: [
          {
            ...tr("n"),
            format: "mp3",
            sizeBytes: 1,
            uploadedBy: "s",
            uploadedAt: "2026-01-01T00:00:00Z",
            hidden: false,
            uploadedByName: null,
            uploadedByDeactivated: false,
            source: "admin",
          },
        ],
      },
    });
    expect(html).toContain(copy.full);
    expect(html).toMatch(
      /aria-label="Add Song n to the playlist"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*aria-label="Add Song n to the playlist"/,
    );
  });

  it("re-rendering with a new state shows the new track and order", () => {
    const before = render({ state: st() });
    const after = render({ state: st({ track: tr("c"), playlist: [tr("c"), tr("a")] }) });
    expect(before).toContain("Song b");
    expect(after).not.toContain("Song b");
    expect(after.indexOf("Song c")).toBeLessThan(after.indexOf("Song a"));
  });

  it("a lounge with a slot shows the lounge title and the slot, no jukebox controls", () => {
    const html = render({
      isAdmin: true,
      state: st({ source: "lounge" }),
      lounge: <p>LOUNGE SLOT</p>,
    });
    expect(html).toContain("LOUNGE SLOT");
    expect(html).toContain(musicCopy.lounge.title);
    expect(html).not.toContain(`>${copy.title}<`);
    expect(html).not.toContain(copy.lounge);
    expect(html).not.toContain(copy.skip);
    expect(html).not.toContain(copy.addOpen);
    expect(html).not.toContain("data-remove-track");
    // The slot is ignored for a jukebox.
    const jukebox = render({ lounge: <p>LOUNGE SLOT</p> });
    expect(jukebox).not.toContain("LOUNGE SLOT");
    expect(jukebox).toContain(`>${copy.title}<`);
  });

  it("a lounge or a missing jukebox shows a notice and no controls", () => {
    const lounge = render({ isAdmin: true, state: st({ source: "lounge" }) });
    expect(lounge).toContain(copy.lounge);
    expect(lounge).not.toContain(copy.skip);
    const none = render({ isAdmin: true, state: st({ hasJukebox: false }) });
    expect(none).toContain(copy.noJukebox);
    expect(none).not.toContain(copy.skip);
  });
});

describe("MusicPanelView dialog width", () => {
  it("dialog is wider than max-w-md on wide viewports and stays full width on phones", () => {
    const cls = render()
      .match(/<dialog[^>]*class="([^"]*)"/)![1]!
      .split(/\s+/);
    expect(cls.some((c) => /^lg:max-w-/.test(c))).toBe(true);
    expect(cls).toContain("w-[calc(100%_-_2*var(--space-5))]");
    expect(cls).toContain("max-w-md");
  });
});
