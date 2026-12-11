import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { disableRoom } from "@/server/rooms/disable";
import { deleteRoom } from "@/server/rooms/rooms";
import { deleteMessage, listMessages, postMessage } from "./chat";

// SIM-202: the previous image's chat code against the chat_image schema (expand-only, R2). No image code exists yet.
let pool: pg.Pool;
const NOW = new Date("2026-12-01T05:00:00.000Z");
const DAY = 86_400_000;
const BYTES = Buffer.from("12345678");
const SHA = createHash("sha256").update(BYTES).digest();

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;

async function world() {
  const o = newOrg();
  const room = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
  const member = await addMember(pool, o.orgId);
  const sub = (await one("select sub from members where id = $1", [member])).sub as string;
  return { ...o, room, member, sub };
}
type W = Awaited<ReturnType<typeof world>>;

/** An image message (has_image, body '', request id) with its chat_image row. */
async function imageMessage(w: W, createdAt: Date, room = w.room) {
  const { id } = await one(
    `insert into chat_message (org_id, room_id, author_id, body, has_image, request_id, created_at)
     values ($1, $2, $3, '', true, $4, $5) returning id::text as id`,
    [w.orgId, room, w.member, randomUUID(), createdAt.toISOString()],
  );
  await pool.query(
    `insert into chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes, created_at)
     values ($1, $2, 'image/png', 4, 4, $3, $4, $5, $6)`,
    [w.orgId, id, BYTES.length, SHA, BYTES, createdAt.toISOString()],
  );
  return id as string;
}
const imageCount = (w: W) => count("chat_image where org_id = $1", [w.orgId]);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("chat images schema (db): the previous image's code paths", () => {
  it("unsend works on an image message; has_image stays true", async () => {
    const w = await world();
    const id = await imageMessage(w, new Date(NOW.getTime() - 1000));
    const r = await deleteMessage(pool, w.scope, w.sub, "member", "user", w.room, id, NOW);
    expect(r.ok).toBe(true);
    const row = await one("select body, has_image, deleted_at from chat_message where id = $1", [
      id,
    ]);
    expect(row.deleted_at).not.toBeNull();
    expect(row.body).toBe("");
    expect(row.has_image).toBe(true);
  });

  it("listMessages still lists an image message with an empty body", async () => {
    const w = await world();
    const id = await imageMessage(w, new Date(NOW.getTime() - 1000));
    const r = await listMessages(
      pool,
      w.scope,
      w.sub,
      "member",
      "user",
      w.room,
      { limit: 50 },
      NOW,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.messages.find((m) => m.id === id)?.body).toBe("");
  });

  it("deleteRoom removes the room's messages and their chat_image rows", async () => {
    const w = await world();
    await imageMessage(w, NOW);
    expect(await imageCount(w)).toBe(1);
    expect(await deleteRoom(pool, w.scope, randomUUID(), w.room, true)).toMatchObject({ ok: true });
    expect(await imageCount(w)).toBe(0);
    expect(await count("chat_message where org_id = $1", [w.orgId])).toBe(0);
  });

  it("disableRoom deletes the room's messages and their chat_image rows", async () => {
    const w = await world();
    await imageMessage(w, NOW);
    expect((await disableRoom(pool, w.scope, w.sub, w.room)).ok).toBe(true);
    expect(await imageCount(w)).toBe(0);
    expect(await count("chat_message where org_id = $1", [w.orgId])).toBe(0);
  });

  it("a text post's 7-day sweep removes an expired image message and its image", async () => {
    const w = await world();
    await imageMessage(w, new Date(NOW.getTime() - 8 * DAY));
    const keep = await imageMessage(w, new Date(NOW.getTime() - DAY));
    const r = await postMessage(pool, w.scope, w.sub, "member", w.room, "hello", NOW);
    expect(r).toMatchObject({ ok: true });
    expect(await imageCount(w)).toBe(1);
    expect(await count("chat_image where message_id = $1", [keep])).toBe(1);
  });

  it("an image row of another org cannot be inserted (23503)", async () => {
    const w = await world();
    const other = newOrg();
    const id = await imageMessage(w, NOW);
    await expect(
      pool.query(
        `insert into chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes)
         values ($1, $2, 'image/png', 4, 4, $3, $4, $5)`,
        [other.orgId, id, BYTES.length, SHA, BYTES],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });
});
