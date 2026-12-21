import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NOTIFICATION_ENTITY_TYPES, NOTIFICATION_KINDS } from "./types";
import {
  validateNotificationListQuery,
  parseNotificationCursor,
} from "@/lib/validate/notifications";
import {
  chatMention,
  missionClaimDecided,
  deviceImportAssigned,
  encodeNotificationCursor,
  extensionDecided,
  giftReceived,
  kudosReceived,
  lotteryResult,
  pointsGranted,
  pointsReversed,
  requestDecided,
  retentionCutoff,
  returnConfirmed,
  seatAssigned,
  seatReleased,
  toNotificationDto,
  transferWaiting,
  workDeviceExtension,
  workDeviceReturn,
  workSeatRequest,
} from "./build";

const M = "11111111-1111-4111-8111-111111111111";
const E = "22222222-2222-4222-8222-222222222222";
const ref = { seat: "C302-1", room: "C302" };

describe("builders", () => {
  it("requestDecided: approved / rejected, with and without reason", () => {
    expect(requestDecided(M, E, "approved", ref)).toEqual({
      memberId: M,
      kind: "seat_request_approved",
      entityType: "seat_request",
      entityId: E,
      payload: { seat: "C302-1", room: "C302" },
    });
    const r = requestDecided(M, E, "rejected", ref, "room_disabled");
    expect(r.kind).toBe("seat_request_rejected");
    expect(r.payload).toEqual({ seat: "C302-1", room: "C302", reason: "room_disabled" });
  });

  it("requestDecided: seat_deleted reason", () => {
    const r = requestDecided(M, E, "rejected", ref, "seat_deleted");
    expect(r.kind).toBe("seat_request_rejected");
    expect(r.payload).toEqual({ seat: "C302-1", room: "C302", reason: "seat_deleted" });
  });

  it("seatAssigned and seatReleased (each reason) use the seat as entity", () => {
    const a = seatAssigned(M, E, ref);
    expect([a.kind, a.entityType, a.entityId]).toEqual(["seat_assigned", "seat", E]);
    for (const reason of [
      undefined,
      "replaced",
      "room_disabled",
      "room_deleted",
      "member_deactivated",
    ] as const) {
      const r = seatReleased(M, E, ref, reason);
      expect([r.kind, r.entityType, r.entityId]).toEqual(["seat_released", "seat", E]);
      expect(r.payload.reason).toBe(reason);
      expect("reason" in r.payload).toBe(reason !== undefined);
    }
  });

  it("transferWaiting / returnConfirmed: device_handoff entity, handoff id, empty payload", () => {
    expect(transferWaiting(M, E)).toEqual({
      memberId: M,
      kind: "device_transfer_waiting",
      entityType: "device_handoff",
      entityId: E,
      payload: {},
    });
    expect(returnConfirmed(M, E)).toEqual({
      memberId: M,
      kind: "device_return_confirmed",
      entityType: "device_handoff",
      entityId: E,
      payload: {},
    });
  });

  it("extensionDecided: approved -> device_extension_approved, rejected -> device_extension_rejected", () => {
    expect(extensionDecided(M, E, "approved")).toEqual({
      memberId: M,
      kind: "device_extension_approved",
      entityType: "device",
      entityId: E,
      payload: {},
    });
    const r = extensionDecided(M, E, "rejected");
    expect([r.kind, r.entityType, r.entityId]).toEqual(["device_extension_rejected", "device", E]);
  });
});

describe("work builders (SIM-093.6)", () => {
  it("workSeatRequest: one event per id, seat_request entity, {seat, room} payload; empty ids -> []", () => {
    expect(workSeatRequest([M, E], "r1", ref)).toEqual([
      {
        memberId: M,
        kind: "work_seat_request",
        entityType: "seat_request",
        entityId: "r1",
        payload: ref,
      },
      {
        memberId: E,
        kind: "work_seat_request",
        entityType: "seat_request",
        entityId: "r1",
        payload: ref,
      },
    ]);
    expect(workSeatRequest([], "r1", ref)).toEqual([]);
  });

  it("workDeviceReturn / workDeviceExtension: one event per id, device entity, empty payload", () => {
    expect(workDeviceReturn([M], "d1")).toEqual([
      {
        memberId: M,
        kind: "work_device_return",
        entityType: "device",
        entityId: "d1",
        payload: {},
      },
    ]);
    expect(workDeviceExtension([M, E], "d1").map((e) => e.kind)).toEqual([
      "work_device_extension",
      "work_device_extension",
    ]);
    expect(workDeviceReturn([], "d1")).toEqual([]);
  });
});

describe("retentionCutoff", () => {
  it("is exactly 30 x 24 h before now, with no UTC+7 work-date rounding", () => {
    const a = retentionCutoff(new Date("2026-12-03T17:00:00.000Z"));
    const b = retentionCutoff(new Date("2026-12-03T16:59:59.999Z"));
    expect(a.toISOString()).toBe("2026-11-03T17:00:00.000Z");
    expect(a.getTime() - b.getTime()).toBe(1);
  });
});

describe("cursor", () => {
  const at = "2026-12-03T10:00:00.123456Z";
  it("round-trips", () => {
    expect(parseNotificationCursor(encodeNotificationCursor({ at, id: E }))).toEqual({ at, id: E });
  });
  it("rejects a missing underscore, a bad ISO, a non-canonical uuid and over-long input", () => {
    expect(parseNotificationCursor(`${at}${E}`)).toBeNull();
    expect(parseNotificationCursor(`2026-12-03_${E}`)).toBeNull();
    expect(parseNotificationCursor(`2026-13-45T10:00:00.123456Z_${E}`)).toBeNull();
    expect(parseNotificationCursor(`${at}_AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA`)).toBeNull();
    expect(parseNotificationCursor(`${at}_${"a".repeat(200)}`)).toBeNull();
    expect(parseNotificationCursor("")).toBeNull();
  });
});

describe("validateNotificationListQuery", () => {
  const q = (s: string) => validateNotificationListQuery(new URLSearchParams(s));
  it("defaults to 20 and no cursor; ignores unknown params", () => {
    expect(q("")).toEqual({ ok: true, value: { limit: 20, before: null } });
    expect(q("x=1")).toEqual({ ok: true, value: { limit: 20, before: null } });
  });
  it("limit 50 ok; 0, 51, -1, 1.5, abc and repeats are invalid", () => {
    expect(q("limit=50")).toEqual({ ok: true, value: { limit: 50, before: null } });
    for (const bad of [
      "limit=0",
      "limit=51",
      "limit=-1",
      "limit=1.5",
      "limit=abc",
      "limit=1&limit=2",
    ]) {
      expect(q(bad)).toEqual({ ok: false, field: "limit" });
    }
  });
  it("before must be a valid cursor", () => {
    const c = encodeNotificationCursor({ at: "2026-12-03T10:00:00.123456Z", id: E });
    expect(q(`before=${c}`)).toMatchObject({ ok: true, value: { before: { id: E } } });
    expect(q("before=nope")).toEqual({ ok: false, field: "before" });
  });
});

describe("toNotificationDto", () => {
  const base = {
    id: E,
    kind: "seat_released" as const,
    entity_type: "seat" as const,
    entity_id: M,
    read_at: null,
    created_at: "2026-12-03T10:00:00.000000Z",
  };
  it("toNotificationDto keeps positive safe-integer twoDigitCount / twoDigitAmount, drops bad values", () => {
    const dto = (payload: Record<string, unknown>) =>
      toNotificationDto({ ...base, kind: "lottery_result", payload } as never).payload;
    expect(dto({ twoDigitCount: 3, twoDigitAmount: 300 })).toEqual({
      twoDigitCount: 3,
      twoDigitAmount: 300,
    });
    for (const bad of [0, -1, 1.5, "3", Number.MAX_SAFE_INTEGER + 1]) {
      expect(dto({ twoDigitCount: bad, twoDigitAmount: bad })).toEqual({});
    }
  });
  it("drops unknown payload keys and keeps diacritic codes unchanged; null readAt", () => {
    const d = toNotificationDto({
      ...base,
      payload: {
        seat: "Phòng Họp-1",
        room: "Phòng Họp",
        reason: "replaced",
        name: "x",
        reason2: 1,
      },
    });
    expect(d).toEqual({
      id: E,
      kind: "seat_released",
      entity: { type: "seat", id: M },
      payload: { seat: "Phòng Họp-1", room: "Phòng Họp", reason: "replaced" },
      readAt: null,
      createdAt: "2026-12-03T10:00:00.000000Z",
    });
  });
  it("ignores an unknown reason and a non-object payload", () => {
    expect(toNotificationDto({ ...base, payload: { reason: "other" } }).payload).toEqual({});
    expect(toNotificationDto({ ...base, payload: null }).payload).toEqual({});
  });
});

describe("deviceImportAssigned (SIM-126.1)", () => {
  it("deviceImportAssigned: kind, device entity, payload {count}", () => {
    expect(deviceImportAssigned(M, E, 3)).toEqual({
      memberId: M,
      kind: "device_import_assigned",
      entityType: "device",
      entityId: E,
      payload: { count: 3 },
    });
  });
  it("toNotificationDto keeps a positive integer count only (drops 0, -1, 1.5, '3')", () => {
    const row = (count: unknown) =>
      toNotificationDto({
        id: E,
        kind: "device_import_assigned",
        entity_type: "device",
        entity_id: M,
        read_at: null,
        created_at: "2026-12-03T10:00:00.000000Z",
        payload: { count },
      }).payload;
    expect(row(3)).toEqual({ count: 3 });
    for (const bad of [0, -1, 1.5, "3"]) expect(row(bad)).toEqual({});
  });
});

describe("chatMention (SIM-130)", () => {
  const A = "33333333-3333-4333-8333-333333333333";
  const ROOM = "44444444-4444-4444-8444-444444444444";
  const ref = { room: "C302", sender: "Lan", body: "hi  @Minh\nplease look", messageId: "42" };
  it("chatMention: one event per distinct member, kind chat_mention, entity (room, roomId), payload room/sender/excerpt/messageId", () => {
    expect(chatMention([M, A], ROOM, ref)).toEqual(
      [M, A].map((memberId) => ({
        memberId,
        kind: "chat_mention",
        entityType: "room",
        entityId: ROOM,
        payload: { room: "C302", sender: "Lan", excerpt: "hi @Minh please look", messageId: "42" },
      })),
    );
  });
  it("chatMention excerpt is [Image] for an image message", () => {
    const [e] = chatMention([M], ROOM, { ...ref, body: "", hasImage: true });
    expect(e!.payload.excerpt).toBe("[Image]");
  });
  it("chatMention dedupes member ids", () => {
    expect(chatMention([M, A, M], ROOM, ref).map((e) => e.memberId)).toEqual([M, A]);
    expect(chatMention([], ROOM, ref)).toEqual([]);
  });
  it("chatMention excerpt collapses whitespace and cuts at 80 code points; sender capped at 80 code points", () => {
    const [e] = chatMention([M], ROOM, { ...ref, sender: "S".repeat(120), body: "x".repeat(200) });
    expect([...e!.payload.excerpt!].length).toBe(80);
    expect(e!.payload.excerpt!.endsWith("…")).toBe(true);
    expect([...e!.payload.sender!].length).toBe(80);
  });
  it("chatMention worst-case payload (4-byte characters, Vietnamese diacritics) stays under 1024 UTF-8 bytes as JSON", () => {
    for (const ch of ["\u{1F600}", "ệ"]) {
      const [e] = chatMention([M], ROOM, {
        room: "R".repeat(32),
        sender: ch.repeat(200),
        body: ch.repeat(200),
        messageId: "9223372036854775807",
      });
      expect(new TextEncoder().encode(JSON.stringify(e!.payload)).length).toBeLessThan(1024);
    }
  });
  it("toNotificationDto keeps sender, excerpt and a numeric messageId; drops a non-numeric messageId and stray keys", () => {
    const row = (payload: unknown) =>
      toNotificationDto({
        id: E,
        kind: "chat_mention",
        entity_type: "room",
        entity_id: ROOM,
        read_at: null,
        created_at: "2026-12-03T10:00:00.000000Z",
        payload,
      }).payload;
    expect(row({ room: "R", sender: "S", excerpt: "e", messageId: "42", extra: 1 })).toEqual({
      room: "R",
      sender: "S",
      excerpt: "e",
      messageId: "42",
    });
    expect(row({ messageId: "4x" })).toEqual({});
    expect(row({ messageId: 42 })).toEqual({});
  });
});

describe("points notifications (SIM-146)", () => {
  it("pointsGranted / pointsReversed: kind, entity (points, ledger id), payload {amount}", () => {
    expect(pointsGranted(M, E, 20)).toEqual({
      memberId: M,
      kind: "points_granted",
      entityType: "points",
      entityId: E,
      payload: { amount: 20 },
    });
    expect(pointsGranted(M, E, 20, "Great")).toMatchObject({
      payload: { amount: 20, excerpt: "Great" },
    });
    expect(pointsGranted(M, E, 20, "")).toMatchObject({ payload: { amount: 20 } });
    expect(pointsReversed(M, E, 20)).toMatchObject({
      kind: "points_reversed",
      payload: { amount: 20 },
    });
  });
  it("toNotificationDto keeps a positive integer amount only", () => {
    const dto = (amount: unknown) =>
      toNotificationDto({
        id: "n",
        kind: "points_granted",
        entity_type: "points",
        entity_id: E,
        payload: { amount },
        read_at: null,
        created_at: "x",
      }).payload;
    expect(dto(20)).toEqual({ amount: 20 });
    for (const bad of [0, -5, 1.5, "5"]) expect(dto(bad)).toEqual({});
  });
  it("kinds and entity types equal the lists in the migration's checks", () => {
    const dir = "db/migrations";
    const latest = (name: string) =>
      readdirSync(dir)
        .filter((f) => f.endsWith(".sql"))
        .sort()
        .reverse()
        .map((f) => readFileSync(`${dir}/${f}`, "utf8"))
        .find((s) => s.includes(`add constraint ${name} check`)) ?? "";
    const list = (name: string) => {
      const sql = latest(name);
      const m = new RegExp(`${name} check \\(\\s*(?:kind|entity_type) in \\(([^)]*)\\)`).exec(sql);
      return [...(m?.[1] ?? "").matchAll(/'([^']+)'/g)].map((x) => x[1]).sort();
    };
    expect(list("notifications_kind_check")).toEqual([...NOTIFICATION_KINDS].sort());
    expect(list("notifications_entity_type_check")).toEqual([...NOTIFICATION_ENTITY_TYPES].sort());
  });
});

describe("mission claim notifications (SIM-188)", () => {
  const ref = { mission: "Survey", amount: 10, note: "Thanks" };
  it("missionClaimDecided approved: kind, entity (points, claim id), payload {mission, amount, excerpt}", () => {
    expect(missionClaimDecided("m1", "c1", "approved", ref)).toEqual({
      memberId: "m1",
      kind: "mission_claim_approved",
      entityType: "points",
      entityId: "c1",
      payload: { mission: "Survey", amount: 10, excerpt: "Thanks" },
    });
  });
  it("rejected: no amount; note null or blank gives no excerpt key; whitespace collapses like excerpt()", () => {
    const rej = (note: string | null) =>
      missionClaimDecided("m1", "c1", "rejected", { ...ref, note });
    expect(rej("a \n  b").payload).toEqual({ mission: "Survey", excerpt: "a b" });
    expect(rej(null).payload).toEqual({ mission: "Survey" });
    expect(rej("  ").payload).toEqual({ mission: "Survey" });
    expect(rej("x").kind).toBe("mission_claim_rejected");
  });
  it("4-byte characters: 100-char title and 200-char note stay under 1024 bytes and the excerpt ends in an ellipsis", () => {
    const e = missionClaimDecided("m1", "c1", "approved", {
      mission: "😀".repeat(100),
      amount: 1000,
      note: "😀".repeat(200),
    });
    expect(Buffer.byteLength(JSON.stringify(e.payload))).toBeLessThanOrEqual(1024);
    expect(e.payload.excerpt?.endsWith("…")).toBe(true);
  });
  it("toNotificationDto keeps a string mission, drops a non-string mission", () => {
    const dto = (mission: unknown) =>
      toNotificationDto({
        id: "n",
        kind: "mission_claim_approved",
        entity_type: "points",
        entity_id: "c1",
        payload: { mission },
        read_at: null,
        created_at: "x",
      }).payload;
    expect(dto("Survey")).toEqual({ mission: "Survey" });
    expect(dto(5)).toEqual({});
  });
});

describe("kudosReceived (SIM-171)", () => {
  it("kind, entity (points, ledger id), payload {amount, sender} and nothing else", () => {
    expect(kudosReceived(M, E, { amount: 5, sender: "Lan" })).toEqual({
      memberId: M,
      kind: "kudos_received",
      entityType: "points",
      entityId: E,
      payload: { amount: 5, sender: "Lan" },
    });
  });
  it("a null sender has no sender key; a long sender is cut to 80 code points", () => {
    expect(kudosReceived(M, E, { amount: 5, sender: null }).payload).toEqual({ amount: 5 });
    const p = kudosReceived(M, E, { amount: 5, sender: "😀".repeat(100) }).payload;
    expect([...(p.sender ?? "")]).toHaveLength(80);
  });
});

describe("giftReceived (SIM-258)", () => {
  it("kind, entity (points, ledger id), payload {amount, sender, excerpt}", () => {
    expect(giftReceived(M, E, { amount: 20, sender: "Lan", message: "Thanks" })).toEqual({
      memberId: M,
      kind: "gift_received",
      entityType: "points",
      entityId: E,
      payload: { amount: 20, sender: "Lan", excerpt: "Thanks" },
    });
  });
  it("no message has no excerpt key; sender cut to 80 code points; excerpt cut to 80", () => {
    expect(giftReceived(M, E, { amount: 5, sender: null, message: null }).payload).toEqual({
      amount: 5,
    });
    const p = giftReceived(M, E, {
      amount: 5,
      sender: "😀".repeat(100),
      message: "x".repeat(200),
    }).payload;
    expect([...(p.sender ?? "")]).toHaveLength(80);
    expect([...(p.excerpt ?? "")].length).toBeLessThanOrEqual(80);
  });
});

describe("lottery result notifications (SIM-215)", () => {
  it("lotteryResult: entity points/draw id, payload {drawNo, number, amount} on a win, {drawNo, number} otherwise", () => {
    expect(lotteryResult(M, E, { drawNo: 12, number: "472", amount: 1234 })).toEqual({
      memberId: M,
      kind: "lottery_result",
      entityType: "points",
      entityId: E,
      payload: { drawNo: 12, number: "472", amount: 1234 },
    });
    expect(lotteryResult(M, E, { drawNo: 12, number: "007", amount: 0 }).payload).toEqual({
      drawNo: 12,
      number: "007",
    });
  });
  it("lotteryResult: twoDigitCount/twoDigitAmount only when > 0; exact payload unchanged", () => {
    expect(
      lotteryResult(M, E, {
        drawNo: 12,
        number: "158",
        amount: 700,
        twoDigitCount: 3,
        twoDigitAmount: 300,
      }).payload,
    ).toEqual({ drawNo: 12, number: "158", amount: 700, twoDigitCount: 3, twoDigitAmount: 300 });
    expect(
      lotteryResult(M, E, {
        drawNo: 12,
        number: "158",
        amount: 700,
        twoDigitCount: 0,
        twoDigitAmount: 0,
      }).payload,
    ).toEqual({ drawNo: 12, number: "158", amount: 700 });
  });
  it("toNotificationDto keeps drawNo (integer >= 1) and number (three digits); drops 0, 1.5, '12', '1234', 'abc'", () => {
    const row = (payload: unknown) =>
      toNotificationDto({
        id: E,
        kind: "lottery_result",
        entity_type: "points",
        entity_id: E,
        read_at: null,
        created_at: "2026-12-03T10:00:00.000000Z",
        payload,
      }).payload;
    expect(row({ drawNo: 12, number: "007", amount: 5 })).toEqual({
      drawNo: 12,
      number: "007",
      amount: 5,
    });
    for (const drawNo of [0, 1.5, "12"]) expect(row({ drawNo })).toEqual({});
    for (const number of ["1234", "abc", 7]) expect(row({ number })).toEqual({});
  });
});
