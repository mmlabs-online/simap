import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatDuration } from "@/lib/music/format";
import {
  MUSIC_LIMITS,
  type LoungeItemDto,
  type MusicLibraryTrackDto,
  type MusicStateDto,
} from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import {
  LoungePanelView,
  LoungeQueueButton,
  cancelOnEscape,
  type LoungePanelViewProps,
} from "./LoungePanel";
import type { LoungeCost } from "./lounge-cost";
import { emptyUploadForm, pickFile } from "./music-state";

const copy = musicCopy.lounge;
const item = (n: number, over: Partial<LoungeItemDto> = {}): LoungeItemDto => ({
  id: `i${n}`,
  track: { id: `t${n}`, title: `Song ${n}`, artist: `Art ${n}`, durationMs: 65_000 },
  addedBy: { memberId: `m${n}`, name: `Member ${n}` },
  ...over,
});
const st = (queue: LoungeItemDto[], over: Partial<MusicStateDto> = {}): MusicStateDto => ({
  roomId: "r",
  source: "lounge",
  hasJukebox: false,
  status: queue.length ? "playing" : "stopped",
  track: queue[0]?.track ?? null,
  startedAtMs: queue.length ? 1 : null,
  pausedOffsetMs: null,
  serverTimeMs: 2,
  playlist: [],
  queue,
  ...over,
});
const noop = () => {};
const libTrack = (n: number): MusicLibraryTrackDto => ({
  id: `t${n}`,
  title: `Song ${n}`,
  artist: null,
  format: "mp3",
  durationMs: 1000,
  sizeBytes: 1,
  uploadedBy: "s",
  uploadedAt: "2026-01-01T00:00:00Z",
  hidden: false,
  uploadedByName: null,
  uploadedByDeactivated: false,
  source: "admin",
});
const props = (over: Partial<LoungePanelViewProps> = {}): LoungePanelViewProps => ({
  state: st([item(1), item(2), item(3)]),
  checkedInHere: false,
  isAdmin: false,
  ownMemberId: null,
  cost: { kind: "off" },
  onRetryCost: noop,
  skip: { confirm: null, onAsk: noop, onCancel: noop, onSkip: noop },
  busy: false,
  error: null,
  announce: "",
  onRemove: noop,
  queueSearch: { query: "", onQuery: noop },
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
  mine: {
    open: false,
    onToggle: noop,
    status: "idle",
    tracks: [],
    confirmId: null,
    onAskDelete: noop,
    onCancelDelete: noop,
    onDelete: noop,
    onRetry: noop,
  },
  upload: {
    open: false,
    onToggle: noop,
    form: emptyUploadForm(),
    error: null,
    uploading: false,
    cancelled: false,
    quota: null,
    onPick: noop,
    onTitle: noop,
    onArtist: noop,
    onLicence: noop,
    onSubmit: noop,
    onCancel: noop,
  },
  ...over,
});
const render = (over: Partial<LoungePanelViewProps> = {}) =>
  renderToStaticMarkup(<LoungePanelView {...props(over)} />);

describe("LoungePanelView now playing", () => {
  it("shows title, artist and added by, with diacritics kept", () => {
    const q = [item(1, { addedBy: { memberId: "m", name: "Nguyễn Văn A" } })];
    const html = render({ state: st(q) });
    expect(html).toContain("Song 1");
    expect(html).toContain("Art 1");
    expect(html).toContain(copy.addedBy("Nguyễn Văn A"));
  });
  it("falls back to no artist, and says nothing is playing when stopped", () => {
    const q = [item(1, { track: { id: "t1", title: "S", artist: null, durationMs: 1000 } })];
    expect(render({ state: st(q) })).toContain(musicCopy.list.noArtist);
    expect(render({ state: st([]) })).toContain(copy.nothingPlaying);
  });
});

describe("LoungePanelView queue", () => {
  it("is an ol in state order with the adder, duration and a text badge on the head", () => {
    const html = render();
    const ol = html.indexOf("<ol");
    expect(ol).toBeGreaterThan(-1);
    const at = (s: string) => html.indexOf(s, ol);
    expect(at("Song 1")).toBeLessThan(at("Song 2"));
    expect(at("Song 2")).toBeLessThan(at("Song 3"));
    expect(html).toContain("Member 3");
    expect(html).toContain(formatDuration(65_000));
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html).toContain(`>${copy.nowPlayingBadge}<`);
  });
  it("shows the empty text", () => {
    expect(render({ state: st([]) })).toContain(copy.queueEmpty);
  });
  it("shows the track count next to the heading and each position for screen readers", () => {
    const html = render();
    expect(html).toContain(copy.queueCount(3));
    expect(html).toContain(copy.position(2, 3));
    expect(render({ state: st([]) })).not.toContain(copy.queueCount(0));
  });
});

const searchItems = () => [
  item(1),
  item(2, { track: { id: "t2", title: "Other", artist: "Art 2", durationMs: 1000 } }),
  item(3, { track: { id: "t3", title: "TINH HÀ", artist: "Ca sĩ", durationMs: 1000 } }),
];
const liCount = (html: string) => (html.match(/<li[ >]/g) ?? []).length;

describe("LoungePanelView queue search", () => {
  it("queue search renders a field and filters rows by artist or diacritic-free title, keeping real positions", () => {
    const state = st(searchItems());
    const all = render({ state });
    expect(all).toContain(`type="search"`);
    expect(all).toContain(copy.queueSearchLabel);
    expect(liCount(all)).toBe(3);

    const byTitle = render({ state, queueSearch: { query: "tinh ha", onQuery: noop } });
    expect(liCount(byTitle)).toBe(1);
    expect(byTitle).toContain("TINH HÀ");
    expect(byTitle.slice(byTitle.indexOf("<ol"))).not.toContain("Song 1");
    expect(byTitle).toContain(">3<");
    expect(byTitle).toContain(copy.position(3, 3));

    const byArtist = render({ state, queueSearch: { query: "ART 2", onQuery: noop } });
    expect(liCount(byArtist)).toBe(1);
    expect(byArtist).toContain("Other");
  });
  it("no match shows the no-match message and no list; empty queue shows no search field", () => {
    const none = render({
      state: st(searchItems()),
      queueSearch: { query: "zzz", onQuery: noop },
    });
    expect(none).toContain(copy.queueNoMatch);
    expect(none).not.toContain("<ol");
    expect(none).toContain(`type="search"`);
    const empty = render({ state: st([]) });
    expect(empty).not.toContain(`type="search"`);
    expect(empty).toContain(copy.queueEmpty);
  });
  it("filtered rows keep remove target and skip", () => {
    const state = st(searchItems());
    const shownHead = render({
      state,
      isAdmin: true,
      checkedInHere: true,
      ownMemberId: "m1",
      queueSearch: { query: "song 1", onQuery: noop },
    });
    expect(shownHead).toContain(`data-item-id="i1"`);
    expect(shownHead).not.toContain(`data-item-id="i3"`);
    expect(shownHead).toContain(`>${copy.nowPlayingBadge}<`);
    expect(shownHead).toContain(copy.removePlayingLabel("Song 1", "Member 1"));
    const hiddenHead = render({
      state,
      isAdmin: true,
      checkedInHere: true,
      ownMemberId: "m1",
      queueSearch: { query: "tinh ha", onQuery: noop },
    });
    expect(hiddenHead).toContain(`data-item-id="i3"`);
    expect(hiddenHead).toContain(copy.removeLabel("TINH HÀ", "Member 3"));
    expect(hiddenHead).not.toContain('text-workspace-action">');
    expect(hiddenHead).not.toContain("aria-current");
  });
  it("queue row is two lines: title and one merged meta line", () => {
    const long = "L".repeat(80);
    const html = render({
      state: st([
        item(1),
        item(2, {
          track: { id: "t2", title: long, artist: "Art 2", durationMs: 65_000 },
          uploadedBy: { name: "Uploader U", deactivated: false },
          uploadedAt: "2026-01-02T03:04:00Z",
        }),
      ]),
    });
    const li = html.split("<li")[2]!;
    expect(li).toContain(`title="${long}"`);
    expect(li.match(/class="[^"]*\btruncate\b[^"]*"/g)).toHaveLength(2);
    const at = li.indexOf("data-queue-meta");
    expect(at).toBeGreaterThan(-1);
    const meta = li.slice(at);
    expect(meta).toContain("Art 2");
    expect(meta).toContain("Member 2");
    expect(meta).toContain(formatDuration(65_000));
    expect(meta).toContain("Uploader U");
  });
});

describe("LoungePanelView add", () => {
  it("not checked in: no Add track, the check-in note", () => {
    const html = render();
    expect(html).not.toContain(copy.addOpen);
    expect(html).toContain(copy.checkInToListen);
  });
  it("checked in here: Add track, no note", () => {
    const html = render({ checkedInHere: true });
    expect(html).toContain(`>${copy.addOpen}<`);
    expect(html).not.toContain(copy.checkInToListen);
  });
  it("a full queue blocks Add with the note", () => {
    const queue = Array.from({ length: MUSIC_LIMITS.loungeQueueMax }, (_, i) => item(i + 100));
    const html = render({
      checkedInHere: true,
      state: st(queue),
      add: { ...props().add, open: true, status: "ready", tracks: [libTrack(1)] },
    });
    expect(html).toContain(copy.full);
    expect(html).toMatch(
      /aria-label="Add Song 1 to the queue"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*aria-label="Add Song 1 to the queue"/,
    );
  });
  it("queued tracks are left out of the picker", () => {
    const html = render({
      checkedInHere: true,
      add: { ...props().add, open: true, status: "ready", tracks: [libTrack(1), libTrack(9)] },
    });
    expect(html).not.toContain(copy.addLabel("Song 1"));
    expect(html).toContain(copy.addLabel("Song 9"));
  });
});

describe("LoungePanelView action bar", () => {
  it("checked in: Add track, Upload MP3 and My uploads in one labelled group", () => {
    const html = render({ checkedInHere: true });
    const group = html.match(/<div role="group" aria-label="Add music"[^>]*>.*?<\/div>/)?.[0] ?? "";
    for (const t of [copy.addOpen, copy.uploadOpen, copy.mineOpen]) expect(group).toContain(t);
  });
  it("not checked in: only My uploads in the group", () => {
    const html = render();
    expect(html).toContain(copy.mineOpen);
    expect(html).not.toContain(copy.addOpen);
  });
});

describe("LoungePanelView upload", () => {
  const mineOpen = { ...props().mine, open: true, status: "ready" as const };
  it("not checked in: no Upload MP3 toggle and no upload form markup", () => {
    const html = render({ upload: { ...props().upload, open: true } });
    expect(html).not.toContain(copy.uploadOpen);
    expect(html).not.toContain("<form");
  });
  it("checked in here: Upload MP3 toggle with aria-expanded/aria-controls", () => {
    const html = render({ checkedInHere: true });
    const btn =
      html.match(/<button[^>]*>(?:(?!<\/button>).)*Upload MP3<\/span><\/button>/)?.[0] ?? "";
    expect(btn).toContain('aria-expanded="false"');
    const id = btn.match(/aria-controls="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}" hidden=""`);
  });
  it("Upload, Add track and My uploads: only the open one renders its body", () => {
    const base = { checkedInHere: true };
    const up = render({ ...base, upload: { ...props().upload, open: true } });
    expect(up).toContain("<form");
    const upBtn =
      up.match(/<button[^>]*>(?:(?!<\/button>).)*Upload MP3<\/span><\/button>/)?.[0] ?? "";
    expect(upBtn).toContain('aria-expanded="true"');
    const add = render({
      ...base,
      add: { ...props().add, open: true, status: "ready", tracks: [libTrack(9)] },
    });
    expect(add).not.toContain("<form");
    expect(add).toContain(copy.addLabel("Song 9"));
    const mine = render({ ...base, mine: mineOpen });
    expect(mine).not.toContain("<form");
    expect(mine).toContain(copy.mineEmpty);
  });
});

describe("LoungePanelView remove", () => {
  it("Admin: a Remove per item, named with title and adder, the head with the skip hint", () => {
    const html = render({ isAdmin: true });
    expect(html.match(/data-item-id=/g)).toHaveLength(3);
    expect(html).toContain(copy.removePlayingLabel("Song 1", "Member 1"));
    expect(html).toContain(copy.removeLabel("Song 2", "Member 2"));
  });
  it("User and Manager: no Remove markup", () => {
    const html = render({ isAdmin: false, checkedInHere: true });
    expect(html).not.toContain("data-item-id");
    expect(html).not.toContain(copy.removeLabel("Song 2", "Member 2"));
  });
});

describe("LoungePanelView accessibility", () => {
  it("the error is a role=alert and the announcement a polite live region", () => {
    const html = render({ error: "Boom", announce: "Added it" });
    expect(html).toMatch(/role="alert"[^>]*>Boom/);
    expect(html).toMatch(/aria-live="polite"[^>]*>Added it/);
  });
  it("the queue heading takes focus programmatically", () => {
    expect(render()).toMatch(/<h3 id="[^"]+" tabindex="-1"[^>]*>Queue</i);
  });
});

describe("LoungeQueueButton", () => {
  const html = (state: MusicStateDto | null) =>
    renderToStaticMarkup(<LoungeQueueButton state={state} onOpen={noop} />);
  it("renders nothing for no state or a jukebox", () => {
    expect(html(null)).toBe("");
    expect(html(st([], { source: "jukebox" }))).toBe("");
  });
  it("for a lounge shows the count with an accessible name and aria-haspopup", () => {
    const out = html(st([item(1), item(2)]));
    expect(out).toContain(copy.open(2));
    expect(out).toContain(`aria-label="${copy.openLabel(2)}"`);
    expect(out).toContain('aria-haspopup="dialog"');
  });
});

const upl = {
  uploadedBy: { name: "Nguyễn Văn Ánh", deactivated: false },
  uploadedAt: "2026-03-05T17:30:00Z",
};
const AT = "06 Mar 2026, 00:30";
const mineProps = (over: Partial<LoungePanelViewProps["mine"]> = {}) =>
  props({
    mine: {
      ...props().mine,
      open: true,
      status: "ready",
      tracks: [
        { ...libTrack(1), mine: true, uploadedByName: "Me", uploadedAt: "2026-03-05T17:30:00Z" },
        { ...libTrack(2), mine: false },
      ],
      ...over,
    },
  });

describe("LoungePanelView uploader", () => {
  it("now playing and every queue item show Added by and Uploaded by NAME on DATE", () => {
    const html = render({ state: st([item(1, upl), item(2, upl)]) });
    // now playing once, each queue row twice (meta text and its title attribute)
    expect(html.split(`Uploaded by Nguyễn Văn Ánh on ${AT}`)).toHaveLength(6);
    expect(html).toContain(copy.addedBy("Member 1"));
  });
  it("shows the deactivated mark and the former member text", () => {
    const html = render({
      state: st([
        item(1, { uploadedBy: { name: null, deactivated: true }, uploadedAt: upl.uploadedAt }),
      ]),
    });
    expect(html).toContain(`Uploaded by a former member on ${AT} · Deactivated`);
  });
  it("an item without uploader fields renders no uploader line", () => {
    expect(render({ state: st([item(1)]) })).not.toContain("Uploaded by");
  });
  it("Add track rows show the uploader and upload date", () => {
    const html = render({
      checkedInHere: true,
      add: {
        ...props().add,
        open: true,
        status: "ready",
        tracks: [{ ...libTrack(5), uploadedByName: "Binh", uploadedAt: "2026-03-05T17:30:00Z" }],
      },
    });
    expect(html).toContain(`Uploaded by Binh on ${AT}`);
  });
});

describe("LoungePanelView my uploads", () => {
  it("My uploads shows for a viewer not checked in, and its toggle has aria-expanded/aria-controls", () => {
    const html = render({ checkedInHere: false });
    expect(html).toContain(`>${copy.mineOpen}<`);
    expect(html).toMatch(/aria-expanded="false"[^>]*aria-controls="[^"]+"/);
    expect(renderToStaticMarkup(<LoungePanelView {...mineProps()} />)).toMatch(
      /aria-expanded="true"[^>]*data-mine-toggle/,
    );
  });
  it("My uploads lists only mine; no Delete markup for others' tracks", () => {
    const html = renderToStaticMarkup(<LoungePanelView {...mineProps()} />);
    expect(html).toContain(copy.deleteOwnLabel("Song 1"));
    expect(html).not.toContain(copy.deleteOwnLabel("Song 2"));
    expect(html.split("data-own-track-id").length - 1).toBe(1);
  });
  it("is empty without own tracks", () => {
    const html = renderToStaticMarkup(
      <LoungePanelView {...mineProps({ tracks: [{ ...libTrack(2), mine: false }] })} />,
    );
    expect(html).toContain(copy.mineEmpty);
  });
  it("Delete my upload opens an inline confirm in place of the row's Delete button", () => {
    const html = renderToStaticMarkup(<LoungePanelView {...mineProps({ confirmId: "t1" })} />);
    expect(html).toContain(musicCopy.delete.body("Song 1"));
    expect(html).toContain(copy.deleteQueueNote);
    expect(html).toContain(`>${copy.deleteKeep}<`);
    expect(html).not.toContain("data-own-track-id");
  });
  it("confirm is a labelled group with a Keep button", () => {
    const html = renderToStaticMarkup(<LoungePanelView {...mineProps({ confirmId: "t1" })} />);
    const label = /role="group" aria-labelledby="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`id="${label}"`);
    expect(html).toContain("data-own-keep");
  });
});

describe("cancelOnEscape", () => {
  const fake = (key: string) => ({ key, preventDefault: vi.fn(), stopPropagation: vi.fn() });
  it("Escape prevents default, stops propagation and cancels once", () => {
    const e = fake("Escape");
    const onCancel = vi.fn();
    cancelOnEscape(e, onCancel);
    expect(e.preventDefault).toHaveBeenCalledTimes(1);
    expect(e.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it.each(["Enter", "Tab"])("%s does nothing", (key) => {
    const e = fake(key);
    const onCancel = vi.fn();
    cancelOnEscape(e, onCancel);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(e.stopPropagation).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

const on = (
  spend: number | null,
  over: Partial<{ upload: number; queue: number; skip: number }> = {},
) =>
  ({
    kind: "on",
    prices: { upload: 1, queue: 1, skip: 2, ...over },
    spend,
    balance: spend === null ? "loading" : "ready",
  }) as LoungeCost;
const here = { checkedInHere: true };

describe("LoungePanelView prices", () => {
  it("points on: balance line, restart note and priced tabs, with a decorative icon", () => {
    const html = render({ ...here, cost: on(12) });
    expect(html).toContain(copy.balance);
    expect(html).toContain("12 cookies");
    expect(html).toContain(copy.restartNote);
    expect(html).toMatch(/Add ·[^<]*<span[^>]*><img[^>]*aria-hidden="true"[^>]*\/>1 cookie/);
    expect(html).toMatch(/Upload MP3 ·[^<]*<span[^>]*><img[^>]*\/>2 cookies/);
    expect(html.slice(html.indexOf("</ol>"))).not.toContain("truncate");
    expect(html).toContain("break-words text-center");
  });
  it("points off: no cookie, no balance, no restart note, plain tab labels", () => {
    const html = render({ ...here, ownMemberId: "m1" });
    expect(html).not.toContain("cookie");
    expect(html).not.toContain(copy.balance);
    expect(html).not.toContain(copy.restartNote);
    expect(html).toContain(`>${copy.addOpen}<`);
    expect(html).toContain(`>${copy.uploadOpen}<`);
  });
  it("zero prices read free", () => {
    const html = render({ ...here, cost: on(0, { queue: 0, upload: 0 }) });
    expect(html).toContain("Add · free");
    expect(html).toContain("Upload MP3 · free");
  });
  it("balance loading and failed", () => {
    expect(render({ ...here, cost: on(null) })).toContain(copy.balanceLoading);
    const failed = render({
      ...here,
      cost: { ...(on(1) as object), balance: "failed" } as LoungeCost,
    });
    expect(failed).toContain(copy.balanceFailed);
    expect(failed).toContain(`>${copy.retryCost}<`);
  });
  it("a short balance blocks Add rows with the need-more note linked", () => {
    const html = render({
      ...here,
      cost: on(0),
      add: { ...props().add, open: true, status: "ready", tracks: [libTrack(9)] },
    });
    expect(html).toContain(copy.needMore(1, 0));
    const note = /id="([^"]+-note)"/.exec(html)![1]!;
    expect(html).toContain(`aria-describedby="${note}`);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain(copy.addLabelPriced("Song 9", 1));
  });
  it("the upload submit shows the total and a short balance blocks it", () => {
    const html = render({
      ...here,
      cost: on(1),
      upload: {
        ...props().upload,
        open: true,
        form: {
          ...pickFile(emptyUploadForm(), new File([new Uint8Array(1)], "Song.mp3"), {
            mp3Only: true,
          }),
          licence: true,
        },
      },
    });
    expect(html).toContain("Upload and queue");
    expect(html).toContain(copy.needMore(1, 1));
  });
});

describe("LoungePanelView skip", () => {
  const me = { ...here, ownMemberId: "m2" };
  it("another's head with points on: priced Skip with an aria-label starting with its text", () => {
    const html = render({ ...me, cost: on(12) });
    expect(html).toContain(`aria-label="${copy.skipAria("Skip · 2 cookies", "Song 1")}"`);
    expect(html).toContain('data-skip-item-id="i1"');
    expect(html).toContain("min-h-11");
    expect(html).not.toContain('role="group" aria-labelledby');
  });
  it("another's head with points off: no Skip; own head: plain Skip", () => {
    expect(render({ ...me })).not.toContain("data-skip-item-id");
    const own = render({ ...here, ownMemberId: "m1" });
    expect(own).toContain(`aria-label="${copy.skipAria("Skip", "Song 1")}"`);
  });
  it("own head with points on reads Skip (free) with no confirm, even if a confirm names another item", () => {
    const html = render({
      ...here,
      ownMemberId: "m1",
      cost: on(12),
      skip: { ...props().skip, confirm: { itemId: "i2", price: 2 } },
    });
    expect(html).toContain(copy.skipFree);
    expect(html).not.toContain(copy.skipKeep);
  });
  it("Skip only on the head; Admin sees Remove and no Skip; not checked in sees none", () => {
    const html = render({ ...me, cost: on(12) });
    expect(html.match(/data-skip-item-id/g)).toHaveLength(1);
    const admin = render({ ...me, isAdmin: true, cost: on(12) });
    expect(admin).not.toContain("data-skip-item-id");
    expect(admin).toContain("data-item-id");
    expect(render({ ownMemberId: "m2", cost: on(12) })).not.toContain("data-skip-item-id");
  });
  it("an open confirm is a labelled group with the price, the balance after, Skip and Keep playing", () => {
    const html = render({
      ...me,
      cost: on(12),
      skip: { ...props().skip, confirm: { itemId: "i1", price: 2 } },
    });
    expect(html).toContain(copy.skipConfirm("Song 1", 2, 12));
    expect(html).toContain("10 cookies left after");
    expect(html).toContain(`>${copy.skipConfirmGo(2)}<`);
    expect(html).toContain("data-skip-keep");
    const label = /role="group" aria-labelledby="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`id="${label}"`);
    const question = /<p id="[^"]+" class="break-words text-label">([^<]*)</.exec(html)![1]!;
    expect(question).not.toContain("Member");
  });
  it("a short balance disables the paid Skip with the reason linked", () => {
    const html = render({ ...me, cost: on(1) });
    expect(html).toContain(copy.needMore(1, 1));
    expect(html).toMatch(
      /aria-describedby="[^"]+"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*aria-describedby/,
    );
  });
  it("a free skip price on another's item has no confirm", () => {
    const html = render({ ...me, cost: on(0, { skip: 0 }) });
    expect(html).toContain(copy.skipFree);
  });
});
