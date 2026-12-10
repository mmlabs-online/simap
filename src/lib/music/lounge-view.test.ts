import { describe, expect, it } from "vitest";
import { loungeView, ownTracks } from "./lounge-view";
import { MUSIC_LIMITS, type LoungeItemDto, type MusicStateDto } from "./types";

const item = (n: number): LoungeItemDto => ({
  id: `i${n}`,
  track: { id: `t${n}`, title: `T${n}`, artist: null, durationMs: 1000 },
  addedBy: { memberId: `m${n}`, name: `M${n}` },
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
const who = { checkedInHere: false, isAdmin: false };

describe("loungeView", () => {
  it("canAdd only when checked in here", () => {
    expect(loungeView(st([]), who).canAdd).toBe(false);
    expect(loungeView(st([]), { ...who, checkedInHere: true }).canAdd).toBe(true);
    expect(loungeView(st([]), { ...who, isAdmin: true }).canAdd).toBe(false);
  });
  it("canRemove only for an Admin", () => {
    expect(loungeView(st([item(1)]), who).canRemove).toBe(false);
    expect(loungeView(st([item(1)]), { ...who, isAdmin: true }).canRemove).toBe(true);
  });
  it("full at exactly the queue limit, not one below", () => {
    const q = (n: number) => Array.from({ length: n }, (_, i) => item(i));
    expect(loungeView(st(q(MUSIC_LIMITS.loungeQueueMax - 1)), who).full).toBe(false);
    expect(loungeView(st(q(MUSIC_LIMITS.loungeQueueMax)), who).full).toBe(true);
  });
  it("playing is the head only while playing", () => {
    expect(loungeView(st([item(1), item(2)]), who).playing?.id).toBe("i1");
    expect(loungeView(st([]), who).playing).toBeNull();
    expect(loungeView(st([item(1)], { status: "stopped" }), who).playing).toBeNull();
  });
  it("keeps the server order and lists the head among the queued track ids", () => {
    const v = loungeView(st([item(3), item(1), item(2)]), who);
    expect(v.items.map((i) => i.id)).toEqual(["i3", "i1", "i2"]);
    expect(v.queuedTrackIds).toEqual(["t3", "t1", "t2"]);
  });
});

describe("ownTracks", () => {
  it("ownTracks keeps only mine === true", () => {
    const list = [{ id: "a", mine: true }, { id: "b", mine: false }, { id: "c" }];
    expect(ownTracks(list).map((t) => t.id)).toEqual(["a"]);
  });
});
