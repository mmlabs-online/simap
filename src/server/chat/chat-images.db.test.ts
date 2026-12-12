import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addMember,
  addRoom,
  addSeat,
  assertTestDb,
  newOrg,
  testEmail,
  testPool,
} from "@/test/db/fixtures";
import { pngChunk, pngOf } from "@/test/photo-fixtures";
import { CHAT_LIMITS } from "@/lib/chat/rate";
import { validateChatImage } from "@/lib/validate/chat-image";
import { disableRoom } from "@/server/rooms/disable";
import { deleteRoom } from "@/server/rooms/rooms";
import { deleteMessage, listMessages, postMessage } from "./chat";
import { postImageMessage, readChatImage, type ChatImageInput } from "./images";

let pool: pg.Pool;
const NOW = new Date("2026-12-01T05:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);
const DAY = 86_400_000;

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;
const subOf = async (memberId: string) =>
  (await one("select sub from members where id = $1", [memberId])).sub as string;
const imgCount = (orgId: string) => count("chat_image where org_id = $1", [orgId]);
const msgCount = (orgId: string) => count("chat_message where org_id = $1", [orgId]);

const png = (w = 30, h = 20, extra: Uint8Array[] = []): ChatImageInput => {
  const r = validateChatImage(pngOf(w, h, { before: extra }), "image/png");
  if (!r.ok) throw new Error("fixture");
  return { mime: r.mime, width: r.width, height: r.height, bytes: Buffer.from(r.bytes) };
};

async function world() {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
  const r2 = await addRoom(pool, o.orgId, "R2", { seatCounter: 1 });
  const x = await addMember(pool, o.orgId);
  const y = await addMember(pool, o.orgId);
  await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: x });
  return { ...o, r1, r2, x, y, xSub: await subOf(x), ySub: await subOf(y) };
}
type W = Awaited<ReturnType<typeof world>>;

const postImg = (
  w: W,
  o: {
    sub?: string;
    room?: string;
    img?: ChatImageInput;
    rid?: string;
    now?: Date;
    access?: "member" | "super_admin";
  } = {},
) =>
  postImageMessage(
    pool,
    w.scope,
    o.sub ?? w.xSub,
    o.access ?? "member",
    o.room ?? w.r1,
    o.img ?? png(),
    o.rid ?? randomUUID(),
    o.now ?? NOW,
  );

/** Seeds an image message directly (any age, any author). */
async function seedImage(w: W, room: string, author: string, createdAt: Date, size = 100) {
  const bytes = Buffer.alloc(size, 7);
  const m = await one(
    `insert into chat_message (org_id, room_id, author_id, body, has_image, request_id, created_at)
     values ($1, $2, $3, '', true, $4, $5) returning id::text as id`,
    [w.orgId, room, author, randomUUID(), createdAt.toISOString()],
  );
  await pool.query(
    `insert into chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes, created_at)
     values ($1, $2, 'image/png', 4, 4, $3, sha256($4::bytea), $4::bytea, $5)`,
    [w.orgId, m.id, size, bytes, createdAt.toISOString()],
  );
  return m.id as string;
}
const seedText = (w: W, room: string, author: string, createdAt: Date) =>
  one(
    `insert into chat_message (org_id, room_id, author_id, body, created_at) values ($1, $2, $3, 'm', $4)
     returning id::text as id`,
    [w.orgId, room, author, createdAt.toISOString()],
  ) as Promise<{ id: string }>;

const read = (
  w: W,
  room: string,
  id: string,
  tier: "user" | "manager" | "admin" = "user",
  inm: string | null = null,
  now = NOW,
) => readChatImage(pool, w.scope, tier, room, id, inm, now);
const notFound = { ok: false, status: 404, code: "not_found" };

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("chat images (db): post", () => {
  it("inserts message (body '', has_image, request_id) and chat_image; DTO image {w,h}; replay false", async () => {
    const w = await world();
    const rid = randomUUID();
    const r = await postImg(w, { rid });
    expect(r).toMatchObject({
      ok: true,
      value: {
        replay: false,
        message: { body: "", deleted: false, image: { width: 30, height: 20 } },
      },
    });
    const m = await one(
      "select body, has_image, request_id, author_id from chat_message where org_id = $1",
      [w.orgId],
    );
    expect(m).toEqual({ body: "", has_image: true, request_id: rid, author_id: w.x });
    expect(await imgCount(w.orgId)).toBe(1);
  });

  it("stored bytes = stripped input; sha256 = sha256(bytes); size = length; created_at = message created_at", async () => {
    const w = await world();
    const text = new TextEncoder().encode("Comment\0secret-gps");
    const raw = pngOf(30, 20, { before: [pngChunk("tEXt", text)] });
    const v = validateChatImage(raw, "image/png");
    if (!v.ok) throw new Error("fixture");
    const r = await postImg(w, {
      img: { mime: v.mime, width: v.width, height: v.height, bytes: Buffer.from(v.bytes) },
    });
    expect(r.ok).toBe(true);
    const row = await one(
      `select ci.bytes, ci.sha256, ci.size_bytes, ci.mime, ci.created_at = m.created_at as same
       from chat_image ci join chat_message m on m.org_id = ci.org_id and m.id = ci.message_id
       where ci.org_id = $1`,
      [w.orgId],
    );
    expect(Buffer.from(row.bytes).equals(Buffer.from(v.bytes))).toBe(true);
    expect(Buffer.from(row.bytes).includes(Buffer.from("secret-gps"))).toBe(false);
    expect(row.sha256.equals(createHash("sha256").update(row.bytes).digest())).toBe(true);
    expect(row.size_bytes).toBe(v.bytes.length);
    expect(row.mime).toBe("image/png");
    expect(row.same).toBe(true);
  });

  it("disabled room 422 room_disabled; super_admin and no member row 422 not_allowed; unknown and other-org room 404; nothing written", async () => {
    const w = await world();
    const off = await addRoom(pool, w.orgId, "R3", { seatCounter: 1 });
    await pool.query("update rooms set disabled_at = $2, disabled_by = 'sub-x' where id = $1", [
      off,
      NOW.toISOString(),
    ]);
    expect(await postImg(w, { room: off })).toEqual({
      ok: false,
      status: 422,
      code: "room_disabled",
    });
    const na = { ok: false, status: 422, code: "not_allowed" };
    expect(await postImg(w, { access: "super_admin" })).toEqual(na);
    expect(await postImg(w, { sub: randomUUID() })).toEqual(na);
    expect(await postImg(w, { room: randomUUID() })).toEqual(notFound);
    const other = await world();
    expect(await postImg(w, { room: other.r1 })).toEqual(notFound);
    expect(await msgCount(w.orgId)).toBe(0);
    expect(await imgCount(w.orgId)).toBe(0);
    expect(await msgCount(other.orgId)).toBe(0);
  });

  it("a failure after the message insert rolls back both rows", async () => {
    const w = await world();
    await expect(postImg(w, { img: { ...png(), mime: "image/webp" } })).rejects.toThrow();
    expect(await msgCount(w.orgId)).toBe(0);
    expect(await imgCount(w.orgId)).toBe(0);
  });

  it("an image post is not a mention, not audited, no notification and no points", async () => {
    const w = await world();
    expect((await postImg(w)).ok).toBe(true);
    expect(await count("audit_log where org_id = $1", [w.orgId])).toBe(0);
    expect(await count("notifications where org_id = $1", [w.orgId])).toBe(0);
    expect(await count("chat_message_mention where org_id = $1", [w.orgId])).toBe(0);
    expect(await count("points_ledger where org_id = $1", [w.orgId])).toBe(0);
  });
});

describe("chat images (db): replay", () => {
  it("same room returns the stored DTO, replay true, nothing new written, even over the image rate", async () => {
    const w = await world();
    const rid = randomUUID();
    const a = await postImg(w, { rid });
    for (let i = 0; i < 9; i++) await postImg(w, { now: at(2000 * (i + 1)) });
    const before = [await msgCount(w.orgId), await imgCount(w.orgId)];
    const b = await postImg(w, { rid, now: at(3000) });
    expect(b).toMatchObject({ ok: true, value: { replay: true } });
    expect(a.ok && b.ok && b.value.message.id).toBe(a.ok && a.value.message.id);
    expect([await msgCount(w.orgId), await imgCount(w.orgId)]).toEqual(before);
  });

  it("an unsent stored message is returned with the deleted DTO and image null", async () => {
    const w = await world();
    const rid = randomUUID();
    const a = await postImg(w, { rid });
    if (!a.ok) throw new Error("post");
    await deleteMessage(
      pool,
      w.scope,
      w.xSub,
      "member",
      "user",
      w.r1,
      a.value.message.id,
      at(1000),
    );
    const b = await postImg(w, { rid, now: at(5000) });
    expect(b).toMatchObject({
      ok: true,
      value: { replay: true, message: { deleted: true, body: null, image: null } },
    });
  });

  it("a requestId used in another room is 409 not_allowed and describes nothing", async () => {
    const w = await world();
    const rid = randomUUID();
    await postImg(w, { rid });
    expect(await postImg(w, { rid, room: w.r2, now: at(5000) })).toEqual({
      ok: false,
      status: 409,
      code: "not_allowed",
    });
    expect(await msgCount(w.orgId)).toBe(1);
  });

  it("the same requestId by another author creates a new message", async () => {
    const w = await world();
    const rid = randomUUID();
    const a = await postImg(w, { rid });
    const b = await postImg(w, { rid, sub: w.ySub, now: at(5000) });
    expect(a.ok && b.ok && a.value.message.id !== b.value.message.id).toBe(true);
    expect(await msgCount(w.orgId)).toBe(2);
  });

  it("an expired unswept stored row is deleted and the post proceeds as new", async () => {
    const w = await world();
    const rid = randomUUID();
    const old = await seedImage(w, w.r1, w.x, at(-8 * DAY));
    await pool.query("update chat_message set request_id = $2 where id = $1", [old, rid]);
    const r = await postImg(w, { rid });
    expect(r).toMatchObject({ ok: true, value: { replay: false } });
    expect(r.ok && r.value.message.id).not.toBe(old);
    expect(await count("chat_message where id = $1", [old])).toBe(0);
    expect(await imgCount(w.orgId)).toBe(1);
  });
});

describe("chat images (db): limits", () => {
  it("10 image posts ok, the 11th is 429 too_many_images with retryAfterS, nothing written", async () => {
    const w = await world();
    for (let i = 0; i < 10; i++) expect((await postImg(w, { now: at(i * 2000) })).ok).toBe(true);
    const r = await postImg(w, { now: at(21_000) });
    // the 10th-newest image (at 0) leaves the window at 600 s: 600 - 21 = 579 s
    expect(r).toEqual({ ok: false, status: 429, code: "too_many_images", retryAfterS: 579 });
    expect(await imgCount(w.orgId)).toBe(10);
    expect(await msgCount(w.orgId)).toBe(10);
    // another member is unaffected
    expect((await postImg(w, { sub: w.ySub, now: at(21_000) })).ok).toBe(true);
  });

  it("an unsent image message still counts", async () => {
    const w = await world();
    for (let i = 0; i < 10; i++) {
      const r = await postImg(w, { now: at(i * 2000) });
      if (!r.ok) throw new Error("post");
      await deleteMessage(
        pool,
        w.scope,
        w.xSub,
        "member",
        "user",
        w.r1,
        r.value.message.id,
        at(i * 2000 + 1000),
      );
    }
    expect(await postImg(w, { now: at(30_000) })).toMatchObject({
      ok: false,
      status: 429,
      code: "too_many_images",
    });
  });

  it("an image post within 1 s of a text post is 429 too_many_messages", async () => {
    const w = await world();
    expect((await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", NOW)).ok).toBe(true);
    expect(await postImg(w, { now: at(500) })).toMatchObject({
      ok: false,
      status: 429,
      code: "too_many_messages",
    });
    expect(await imgCount(w.orgId)).toBe(0);
  });

  it("org cap: sum + size = cap ok; one byte more is 409 chat_images_full; expired, unsent and other-org rows are not counted", async () => {
    const w = await world();
    const img = png();
    const cap = CHAT_LIMITS.orgImageCapBytes;
    // Live rows summing to cap - size (fits exactly), in chunks under the 1 MB row check.
    let left = cap - img.bytes.length;
    const chunk = 1_048_576;
    const ids: string[] = [];
    while (left > 0) {
      const n = Math.min(chunk, left);
      ids.push(await seedImage(w, w.r2, w.y, at(-1000), n));
      left -= n;
    }
    // Not counted: an expired row, another org's row.
    await seedImage(w, w.r2, w.y, at(-8 * DAY), 5000);
    const other = await world();
    await seedImage(other, other.r2, other.y, at(-1000), 5000);
    const full = await postImg(w, { now: at(0) });
    expect(full).toMatchObject({ ok: true });
    // Now at the cap exactly: one more byte is refused.
    expect(await postImg(w, { now: at(2000) })).toEqual({
      ok: false,
      status: 409,
      code: "chat_images_full",
    });
    // An unsent image frees its bytes.
    await deleteMessage(pool, w.scope, w.ySub, "member", "admin", w.r2, ids[0]!, at(3000));
    expect((await postImg(w, { now: at(4000) })).ok).toBe(true);
  }, 60_000);
});

describe("chat images (db): org sweep", () => {
  it("an image post in R1 deletes exactly 20 expired image messages of quiet R2, the next the other 10", async () => {
    const w = await world();
    for (let i = 0; i < 30; i++) await seedImage(w, w.r2, w.y, at(-8 * DAY - i * 1000));
    const live = await seedImage(w, w.r2, w.y, at(-1000));
    const other = await world();
    await seedImage(other, other.r1, other.y, at(-9 * DAY));
    expect((await postImg(w, { now: at(0) })).ok).toBe(true);
    expect(await count("chat_message where room_id = $1", [w.r2])).toBe(11);
    expect(await count("chat_image where org_id = $1", [w.orgId])).toBe(12);
    expect((await postImg(w, { now: at(2000) })).ok).toBe(true);
    expect(await count("chat_message where room_id = $1", [w.r2])).toBe(1);
    expect(await count("chat_message where id = $1", [live])).toBe(1);
    expect(await imgCount(other.orgId)).toBe(1);
  });

  it("a text post in R1 deletes none in R2; the room sweep still runs on an image post", async () => {
    const w = await world();
    for (let i = 0; i < 3; i++) await seedImage(w, w.r2, w.y, at(-8 * DAY - i));
    const oldText = await seedText(w, w.r1, w.x, at(-8 * DAY));
    expect((await postMessage(pool, w.scope, w.ySub, "member", w.r1, "hi", NOW)).ok).toBe(true);
    expect(await count("chat_message where room_id = $1", [w.r2])).toBe(3);
    expect((await postImg(w, { now: at(2000) })).ok).toBe(true);
    expect(await count("chat_message where id = $1", [oldText.id])).toBe(0);
  });
});

describe("chat images (db): read", () => {
  it("a member reads an open-room image: mime, bytes, etag; If-None-Match match is not_modified", async () => {
    const w = await world();
    const r = await postImg(w);
    if (!r.ok) throw new Error("post");
    const id = r.value.message.id;
    const got = await read(w, w.r1, id);
    const stored = await one(
      "select bytes, encode(sha256, 'hex') as sha from chat_image where org_id = $1",
      [w.orgId],
    );
    expect(got).toMatchObject({
      ok: true,
      value: { kind: "bytes", mime: "image/png", etag: `"${stored.sha}"` },
    });
    expect(got.ok && got.value.kind === "bytes" && got.value.bytes.equals(stored.bytes)).toBe(true);
    expect(await read(w, w.r1, id, "user", `"${stored.sha}"`)).toEqual({
      ok: true,
      value: { kind: "not_modified", etag: `"${stored.sha}"` },
    });
    expect(await read(w, w.r1, id, "user", `W/"${stored.sha}", "x"`)).toMatchObject({
      value: { kind: "not_modified" },
    });
    expect(await read(w, w.r1, id, "user", '"other"')).toMatchObject({ value: { kind: "bytes" } });
  });

  it("other org room, other org message, message in another room, unsent, expired and text messages are 404", async () => {
    const w = await world();
    const other = await world();
    const r = await postImg(w);
    if (!r.ok) throw new Error("post");
    const id = r.value.message.id;
    expect(await read(other, w.r1, id)).toEqual(notFound);
    expect(await read(other, other.r1, id)).toEqual(notFound);
    expect(await read(w, w.r2, id)).toEqual(notFound);
    expect(await read(w, randomUUID(), id)).toEqual(notFound);
    expect(await read(w, w.r1, "999999999")).toEqual(notFound);
    const text = await seedText(w, w.r1, w.x, NOW);
    expect(await read(w, w.r1, text.id)).toEqual(notFound);
    const old = await seedImage(w, w.r1, w.x, at(-8 * DAY));
    expect(await read(w, w.r1, old)).toEqual(notFound);
    await deleteMessage(pool, w.scope, w.xSub, "member", "user", w.r1, id, at(1000));
    expect(await read(w, w.r1, id, "user", null, at(2000))).toEqual(notFound);
  });

  it("a User gets 404 on a disabled room; Manager and Admin can read", async () => {
    const w = await world();
    const id = await seedImage(w, w.r2, w.y, NOW);
    await pool.query("update rooms set disabled_at = $2, disabled_by = 'sub-x' where id = $1", [
      w.r2,
      NOW.toISOString(),
    ]);
    expect(await read(w, w.r2, id, "user")).toEqual(notFound);
    expect(await read(w, w.r2, id, "manager")).toMatchObject({ ok: true });
    expect(await read(w, w.r2, id, "admin")).toMatchObject({ ok: true });
  });
});

describe("chat images (db): unsend and list", () => {
  it("unsend deletes the chat_image row, DTO image null, GET 404, audit meta hadImage without bytes", async () => {
    const w = await world();
    const r = await postImg(w);
    if (!r.ok) throw new Error("post");
    const id = r.value.message.id;
    const d = await deleteMessage(pool, w.scope, w.xSub, "member", "user", w.r1, id, at(1000));
    expect(d).toMatchObject({ ok: true, value: { deleted: true, body: null, image: null } });
    expect(await imgCount(w.orgId)).toBe(0);
    expect(await read(w, w.r1, id, "user", null, at(2000))).toEqual(notFound);
    const audit = await one("select meta from audit_log where org_id = $1", [w.orgId]);
    expect(audit.meta).toEqual({ messageId: id, authorId: w.x, own: true, hadImage: true });
    // re-unsend writes nothing
    await deleteMessage(pool, w.scope, w.xSub, "member", "user", w.r1, id, at(3000));
    expect(await count("audit_log where org_id = $1", [w.orgId])).toBe(1);
  });

  it("a Manager cannot unsend another member's image; an Admin can; a text unsend has hadImage false", async () => {
    const w = await world();
    const r = await postImg(w);
    if (!r.ok) throw new Error("post");
    const id = r.value.message.id;
    expect(
      await deleteMessage(pool, w.scope, w.ySub, "member", "manager", w.r1, id, at(1000)),
    ).toEqual({
      ok: false,
      status: 422,
      code: "not_allowed",
    });
    expect(await imgCount(w.orgId)).toBe(1);
    expect(
      await deleteMessage(pool, w.scope, w.ySub, "member", "admin", w.r1, id, at(2000)),
    ).toMatchObject({ ok: true });
    expect(await imgCount(w.orgId)).toBe(0);
    const t = await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", at(5000));
    if (!t.ok) throw new Error("post");
    await deleteMessage(pool, w.scope, w.xSub, "member", "user", w.r1, t.value.id, at(6000));
    const rows = await pool.query(
      "select meta from audit_log where org_id = $1 order by (meta->>'messageId')::bigint",
      [w.orgId],
    );
    expect(rows.rows.map((x) => x.meta.hadImage)).toEqual([true, false]);
  });

  it("list, after and before pages carry image for image messages and null for text", async () => {
    const w = await world();
    await postMessage(pool, w.scope, w.xSub, "member", w.r1, "hi", NOW);
    const r = await postImg(w, { now: at(2000) });
    if (!r.ok) throw new Error("post");
    const list = (q: object) =>
      listMessages(pool, w.scope, w.xSub, "member", "user", w.r1, { limit: 50, ...q }, at(5000));
    const all = await list({});
    expect(all.ok && all.value.messages.map((m) => m.image)).toEqual([
      null,
      { width: 30, height: 20 },
    ]);
    const first = all.ok ? all.value.messages[0]!.id : "";
    const after = await list({ after: first });
    expect(after.ok && after.value.messages.map((m) => m.image)).toEqual([
      { width: 30, height: 20 },
    ]);
    const before = await list({ before: r.value.message.id });
    expect(before.ok && before.value.messages.map((m) => m.image)).toEqual([null]);
  });
});

describe("chat images (db): cascade", () => {
  it("deleteRoom(force) removes the room's chat_image rows only", async () => {
    const w = await world();
    await seedImage(w, w.r1, w.x, NOW);
    await seedImage(w, w.r2, w.y, NOW);
    expect(await deleteRoom(pool, w.scope, randomUUID(), w.r1, true)).toMatchObject({ ok: true });
    expect(await imgCount(w.orgId)).toBe(1);
  });

  it("disableRoom removes the room's chat_image rows in the same transaction", async () => {
    const w = await world();
    await seedImage(w, w.r2, w.y, NOW);
    await seedImage(w, w.r1, w.x, NOW);
    const actor = randomUUID();
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, $3, 'Admin')",
      [w.orgId, actor, testEmail()],
    );
    expect(await disableRoom(pool, w.scope, actor, w.r2)).toMatchObject({ ok: true });
    expect(await count("chat_image where org_id = $1", [w.orgId])).toBe(1);
    expect(await count("chat_message where room_id = $1", [w.r2])).toBe(0);
  });
});
