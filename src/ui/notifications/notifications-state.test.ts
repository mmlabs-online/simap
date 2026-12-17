import { describe, expect, it } from "vitest";
import { NOTIFICATION_KINDS, NOTIFICATION_REASONS } from "@/lib/notifications/types";
import { notificationsCopy } from "../copy/notifications";
import { flowStep, initialFlow } from "../points/celebration-flow";
import type { NotificationItem } from "./notifications-api";
import {
  MARK_CONCURRENCY,
  POLL_LIVE_MS,
  POLL_MS,
  absoluteTime,
  appendPage,
  arrivalDelta,
  chunks,
  countKind,
  countThenFirst,
  countUpdate,
  createRefreshGate,
  markAllLocal,
  markReadLocal,
  markUnreadLocal,
  mergeFirstPage,
  notificationHref,
  notificationText,
  pollDelayMs,
  relativeTime,
  unreadToMark,
} from "./notifications-state";

const item = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: "a",
  kind: "seat_assigned",
  entity: { type: "seat", id: "s1" },
  payload: { seat: "A-01", room: "R1" },
  readAt: null,
  createdAt: "2026-12-03T10:00:00.000000Z",
  ...over,
});

describe("notificationHref", () => {
  it("seat_request_approved and seat_assigned go to /checkin?room=&seat= (encoded)", () => {
    for (const kind of ["seat_request_approved", "seat_assigned"]) {
      expect(notificationHref(item({ kind, payload: { seat: "A-01", room: "R1" } }))).toBe(
        "/checkin?room=R1&seat=A-01",
      );
    }
    const odd = notificationHref(item({ payload: { seat: "Ghế #1 & 2", room: "Phòng họp" } }));
    const q = new URLSearchParams(odd!.split("?")[1]);
    expect(odd!.startsWith("/checkin?")).toBe(true);
    expect(q.get("room")).toBe("Phòng họp");
    expect(q.get("seat")).toBe("Ghế #1 & 2");
    expect(odd).not.toContain("#");
    expect(odd).not.toContain(" ");
  });
  it("room missing or empty goes to My seat; seat missing keeps ?room= only", () => {
    expect(notificationHref(item({ payload: {} }))).toBe("/portal?tab=seat");
    expect(notificationHref(item({ payload: { room: "", seat: "A" } }))).toBe("/portal?tab=seat");
    expect(notificationHref(item({ payload: { room: "R1" } }))).toBe("/checkin?room=R1");
  });
  it("seat_request_rejected and seat_released go to My seat", () => {
    expect(notificationHref(item({ kind: "seat_request_rejected" }))).toBe("/portal?tab=seat");
    expect(notificationHref(item({ kind: "seat_released" }))).toBe("/portal?tab=seat");
  });
  it("device_* with a device entity goes to /devices/<id> (encoded); other entity to the devices tab", () => {
    for (const kind of [
      "device_transfer_waiting",
      "device_return_confirmed",
      "device_extension_approved",
      "device_extension_rejected",
    ]) {
      expect(notificationHref(item({ kind, entity: { type: "device", id: "d 1/x" } }))).toBe(
        "/devices/d%201%2Fx",
      );
      expect(notificationHref(item({ kind, entity: { type: "device_handoff", id: "h" } }))).toBe(
        "/portal?tab=devices",
      );
    }
  });
  it("work_seat_request goes to /approvals; work_device_* to the device, else /devices", () => {
    expect(notificationHref(item({ kind: "work_seat_request" }))).toBe("/approvals");
    for (const kind of ["work_device_return", "work_device_extension"]) {
      expect(notificationHref(item({ kind, entity: { type: "device", id: "d1" } }))).toBe(
        "/devices/d1",
      );
      expect(notificationHref(item({ kind, entity: { type: "device_handoff", id: "h" } }))).toBe(
        "/devices",
      );
    }
  });
  it("device_import_assigned links to the portal devices tab", () => {
    for (const type of ["device", "seat"]) {
      expect(
        notificationHref(item({ kind: "device_import_assigned", entity: { type, id: "d1" } })),
      ).toBe("/portal?tab=devices");
    }
  });
  it("an unknown kind has no link", () => {
    expect(notificationHref(item({ kind: "from_the_future" }))).toBeNull();
  });
});

describe("notificationText", () => {
  it("every kind has text; seat and room codes are inserted as given", () => {
    for (const kind of NOTIFICATION_KINDS) {
      expect(notificationText(item({ kind })).length).toBeGreaterThan(5);
    }
    const t = notificationText(item({ payload: { seat: "Ghế-01", room: "Phòng Á" } }));
    expect(t).toContain("Ghế-01");
    expect(t).toContain("Phòng Á");
  });
  it("seat_deleted sentence", () => {
    const t = notificationText(
      item({
        kind: "seat_request_rejected",
        payload: { seat: "A", room: "R", reason: "seat_deleted" },
      }),
    );
    expect(t).toContain(", because the seat was deleted.");
  });
  it("adds the reason, falls back without codes, and handles an unknown kind", () => {
    for (const reason of NOTIFICATION_REASONS) {
      const t = notificationText(
        item({ kind: "seat_released", payload: { seat: "A", room: "R", reason } }),
      );
      expect(t).toContain(`, because ${notificationsCopy.reasons[reason]}.`);
      expect(t.endsWith("..")).toBe(false);
    }
    expect(notificationText(item({ kind: "seat_request_approved", payload: {} }))).toBe(
      "Your seat request was approved.",
    );
    expect(notificationText(item({ kind: "nope" }))).toBe(notificationsCopy.unknown);
    expect(notificationText(item({ payload: undefined as never }))).toBe(
      "You were assigned a seat.",
    );
  });
});

describe("merging pages", () => {
  const a = item({ id: "a", createdAt: "2026-12-03T10:00:00.000000Z" });
  const b = item({ id: "b", createdAt: "2026-12-03T09:00:00.000000Z" });
  const c = item({ id: "c", createdAt: "2026-12-03T09:00:00.000000Z" });
  it("dedupe by id and keep newest-first (createdAt desc, then id desc); appendPage keeps loaded rows", () => {
    expect(appendPage([a, b], [c, b]).map((n) => n.id)).toEqual(["a", "c", "b"]);
    const local = { ...a, readAt: "local" };
    expect(appendPage([local], [a])[0].readAt).toBe("local");
  });
  it("mergeFirstPage keeps older loaded rows and takes the server's readAt for rows it returns", () => {
    const merged = mergeFirstPage([{ ...a, readAt: "local" }, b], [{ ...a, readAt: "server" }]);
    expect(merged.map((n) => [n.id, n.readAt])).toEqual([
      ["a", "server"],
      ["b", null],
    ]);
  });
  it("mergeFirstPage keeps a local read mark for keepRead ids the server still returns unread; server readAt wins otherwise", () => {
    const prev = [
      { ...a, readAt: "local" },
      { ...b, readAt: "local" },
    ];
    const incoming = [a, b];
    const merged = mergeFirstPage(prev, incoming, new Set(["a"]));
    expect(merged.map((n) => [n.id, n.readAt])).toEqual([
      ["a", "local"],
      ["b", null],
    ]);
    const server = mergeFirstPage(prev, [{ ...a, readAt: "server" }], new Set(["a"]));
    expect(server[0].readAt).toBe("server");
  });
});

describe("read marks", () => {
  const rows = [item({ id: "a" }), item({ id: "b", readAt: "x" }), item({ id: "c" })];
  it("unreadToMark: only unread rows, minus ids already attempted", () => {
    expect(unreadToMark(rows, new Set())).toEqual(["a", "c"]);
    expect(unreadToMark(rows, new Set(["a"]))).toEqual(["c"]);
  });
  it("markReadLocal sets readAt only for the given ids; markUnreadLocal restores null", () => {
    const marked = markReadLocal(rows, ["a", "b"], "now");
    expect(marked.map((n) => n.readAt)).toEqual(["now", "x", null]);
    expect(markUnreadLocal(marked, ["a"]).map((n) => n.readAt)).toEqual([null, "x", null]);
  });
  it("markAllLocal sets readAt on every unread row and leaves read rows unchanged", () => {
    expect(markAllLocal(rows, "now").map((n) => n.readAt)).toEqual(["now", "x", "now"]);
  });
});

describe("time and polling", () => {
  const now = Date.parse("2026-12-03T10:00:00.000Z");
  it("relativeTime: just now, minutes, hours, days; future clamps; invalid returns itself", () => {
    const at = (ms: number) => new Date(now - ms).toISOString();
    expect(relativeTime(at(30_000), now)).toBe(notificationsCopy.time.justNow);
    expect(relativeTime(at(5 * 60_000), now)).toBe(notificationsCopy.time.minutes(5));
    expect(relativeTime(at(3 * 3_600_000), now)).toBe(notificationsCopy.time.hours(3));
    expect(relativeTime(at(2 * 86_400_000), now)).toBe(notificationsCopy.time.days(2));
    expect(relativeTime(at(-60_000), now)).toBe(notificationsCopy.time.justNow);
    expect(relativeTime("not a date", now)).toBe("not a date");
  });
  it("absoluteTime formats in Asia/Ho_Chi_Minh (UTC 17:30 is 00:30 the next day)", () => {
    expect(absoluteTime("2026-03-05T17:30:00.000000Z")).toBe("06 Mar 2026, 00:30");
    expect(absoluteTime("bad")).toBe("bad");
  });
  it("pollDelayMs: hidden null, live 180 s, down 60 s", () => {
    expect(POLL_MS).toBe(60_000);
    expect(POLL_LIVE_MS).toBe(180_000);
    expect(pollDelayMs({ visible: true, live: true })).toBe(POLL_LIVE_MS);
    expect(pollDelayMs({ visible: true, live: false })).toBe(POLL_MS);
    expect(pollDelayMs({ visible: false, live: true })).toBeNull();
    expect(pollDelayMs({ visible: false, live: false })).toBeNull();
  });
  it("arrivalDelta: no baseline -> 0, increase -> delta, equal/decrease -> 0", () => {
    expect(arrivalDelta(null, 5)).toBe(0);
    expect(arrivalDelta(2, 5)).toBe(3);
    expect(arrivalDelta(5, 5)).toBe(0);
    expect(arrivalDelta(5, 2)).toBe(0);
  });
  it("createRefreshGate: request runs when idle, defers while marking, end flushes once; nested begin/end", () => {
    const g = createRefreshGate();
    expect(g.request()).toBe(true);
    expect(g.end()).toBe(false);
    g.begin();
    g.begin();
    expect(g.request()).toBe(false);
    expect(g.request()).toBe(false);
    expect(g.end()).toBe(false);
    expect(g.end()).toBe(true);
    expect(g.end()).toBe(false);
    expect(g.request()).toBe(true);
    g.begin();
    expect(g.end()).toBe(false);
  });
  it("announce copy is singular for 1, plural otherwise", () => {
    expect(notificationsCopy.announce(1)).toBe("1 new notification");
    expect(notificationsCopy.announce(3)).toBe("3 new notifications");
  });
  it("chunks splits ids into groups of MARK_CONCURRENCY", () => {
    const ids = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
    expect(MARK_CONCURRENCY).toBe(4);
    expect(chunks(ids)).toEqual([["1", "2", "3", "4"], ["5", "6", "7", "8"], ["9"]]);
    expect(chunks([])).toEqual([]);
  });
  it("countThenFirst: page 1 loads only after the count settles, and only when open", async () => {
    const log: string[] = [];
    const count = async () => {
      log.push("count:start");
      await Promise.resolve();
      log.push("count:end");
    };
    const first = async () => {
      log.push("first");
    };
    await countThenFirst(count, first, () => true);
    expect(log).toEqual(["count:start", "count:end", "first"]);
    log.length = 0;
    await countThenFirst(count, first, () => false);
    expect(log).toEqual(["count:start", "count:end"]);
  });
});

describe("chat_mention (SIM-130)", () => {
  const ROOM = "44444444-4444-4444-8444-444444444444";
  const mention = (over: Partial<NotificationItem> = {}) =>
    item({
      kind: "chat_mention",
      entity: { type: "room", id: ROOM },
      payload: { room: "C302", sender: "Lan", excerpt: "hi there", messageId: "5" },
      ...over,
    });
  it("chat_mention text names sender, room and excerpt; falls back without them", () => {
    expect(notificationText(mention())).toBe('Lan mentioned you in C302: "hi there"');
    expect(notificationText(mention({ payload: { room: "C302", sender: "Lan" } }))).toBe(
      "Lan mentioned you in C302.",
    );
    expect(notificationText(mention({ payload: {} }))).toBe("Someone mentioned you.");
  });
  it("chat_mention links to /checkin?roomId=<entity id>; a non-room entity or a bad id falls back to /checkin", () => {
    expect(notificationHref(mention())).toBe(`/checkin?roomId=${ROOM}`);
    expect(notificationHref(mention({ entity: { type: "seat", id: ROOM } }))).toBe("/checkin");
    expect(notificationHref(mention({ entity: { type: "room", id: "nope" } }))).toBe("/checkin");
  });
  it("countKind counts only the given ids of that kind", () => {
    const items = [mention({ id: "m1" }), mention({ id: "m2" }), item({ id: "s1" })];
    expect(countKind(items, ["m1", "s1", "zzz"], "chat_mention")).toBe(1);
    expect(countKind(items, [], "chat_mention")).toBe(0);
  });
});

describe("points notifications (SIM-146)", () => {
  const pts = (kind: string, payload: NotificationItem["payload"] = { amount: 20 }) =>
    item({ kind, entity: { type: "points", id: "e1" }, payload });
  it("points_granted / points_reversed link to /portal?tab=points and have text with the amount", () => {
    for (const k of ["points_granted", "points_reversed"]) {
      expect(notificationHref(pts(k))).toBe("/portal?tab=points");
    }
    expect(notificationText(pts("points_granted"))).toBe("The system gave you 20 cookies.");
    expect(notificationText(pts("points_reversed"))).toBe("20 cookies were taken back.");
  });
  it("fallback text without an amount", () => {
    expect(notificationText(pts("points_granted", {}))).toBe("You received cookies.");
    expect(notificationText(pts("points_reversed", {}))).toBe(
      "Some of your cookies were taken back.",
    );
  });
});

describe("mission claim notifications (SIM-188)", () => {
  const mc = (kind: string, payload: Record<string, unknown>) =>
    item({ kind, entity: { type: "points", id: "c1" }, payload });
  it("both kinds link to /portal?tab=points", () => {
    for (const k of ["mission_claim_approved", "mission_claim_rejected"]) {
      expect(notificationHref(mc(k, {}))).toBe("/portal?tab=points");
    }
  });
  it("text with mission, amount and note", () => {
    const p = { mission: "Survey", amount: 10, excerpt: "Thanks" };
    expect(notificationText(mc("mission_claim_approved", p))).toBe(
      'Your claim for "Survey" was approved: you received 10 cookies. Note: "Thanks"',
    );
    expect(
      notificationText(mc("mission_claim_rejected", { mission: "Survey", excerpt: "No" })),
    ).toBe('Your claim for "Survey" was rejected. Note: "No"');
  });
  it("fallback text without mission, amount and note", () => {
    expect(notificationText(mc("mission_claim_approved", {}))).toBe(
      "Your mission claim was approved.",
    );
    expect(notificationText(mc("mission_claim_rejected", {}))).toBe(
      "Your mission claim was rejected.",
    );
  });
});

describe("kudos_received (SIM-171)", () => {
  const kr = (payload: Record<string, unknown>) =>
    item({ kind: "kudos_received", entity: { type: "points", id: "e1" }, payload });
  it("links to /portal?tab=points", () => {
    expect(notificationHref(kr({ amount: 5, sender: "Lan" }))).toBe("/portal?tab=points");
  });
  it("text with sender and amount, and the fallbacks", () => {
    expect(notificationText(kr({ amount: 5, sender: "Lan" }))).toBe(
      "Lan sent you a cookie: +5 cookies.",
    );
    expect(notificationText(kr({ amount: 5 }))).toBe("Someone sent you a cookie: +5 cookies.");
    expect(notificationText(kr({ sender: "Lan" }))).toBe("Lan sent you a cookie.");
  });
});

describe("lottery_result (SIM-215)", () => {
  it("lottery_result links to the Cookies tab", () => {
    const n = item({
      kind: "lottery_result",
      entity: { type: "points", id: "d1" },
      payload: { drawNo: 3, number: "042" },
    });
    expect(notificationHref(n)).toBe("/portal?tab=points");
    expect(notificationText(n)).toBe("SiLoteri draw #3: 0 4 2. No win this time.");
  });
});

describe("BUG-026 arrival signal", () => {
  it("a new unread notification bumps arrivals once and the balance rise it causes runs a celebration check", () => {
    const u = countUpdate(1, 2, 0);
    expect(u).toEqual({ delta: 1, arrivals: 1 });
    // The shell passes balanceTick + arrivals as the balance re-read key: it must change.
    expect(0 + u.arrivals).not.toBe(0 + 0);
    const a = flowStep(initialFlow, { type: "balance", value: 5 });
    const b = flowStep(a.state, { type: "balance", value: 7 });
    expect([a.check, b.check]).toEqual([false, true]);
  });
  it("first load (no baseline), equal count and a drop do not bump arrivals", () => {
    expect(countUpdate(null, 3, 0)).toEqual({ delta: 0, arrivals: 0 });
    expect(countUpdate(2, 2, 4)).toEqual({ delta: 0, arrivals: 4 });
    expect(countUpdate(3, 1, 4)).toEqual({ delta: 0, arrivals: 4 });
  });
  it("a burst raises arrivals once per refresh that saw a rise, not per notification", () => {
    expect(countUpdate(1, 4, 2)).toEqual({ delta: 3, arrivals: 3 });
  });
});
