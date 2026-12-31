// Scripted check of the real db/migrations against a real Postgres (CI and local `pnpm schema:check`).
// Refuses a non-local DATABASE_URL (exit 2, before connecting). Creates a throwaway database from DATABASE_URL, applies the migrations, runs catalogue and constraint cases, seeds
// twice, drops the database. Prints step names and pass/FAIL only: never the URL, row values or Postgres detail.
import { randomBytes, randomUUID } from "node:crypto";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { runMigrations } from "../db/migrator.js";
import { SEED_ORGS, assertDevSeedTarget, seedDev, seedRows } from "../db/seeder.js";

const base = process.env.DATABASE_URL;
if (!base) {
  console.error("DATABASE_URL is not set");
  process.exit(2);
}
try {
  assertDevSeedTarget({ databaseUrl: base, nodeEnv: process.env.NODE_ENV });
} catch (err) {
  console.error(`schema check refused: ${err instanceof Error ? err.message : "bad target"}`);
  process.exit(2);
}

const dbName = `simap_schema_${randomBytes(6).toString("hex")}`;
const url = (() => {
  const u = new URL(base);
  u.pathname = `/${dbName}`;
  return u.toString();
})();
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../db/migrations");

let failed = false;
/** @type {string | null} */
let stageDir = null;
function check(/** @type {string} */ step, /** @type {boolean} */ ok) {
  console.log(`${ok ? "pass" : "FAIL"}: ${step}`);
  if (!ok) failed = true;
}

const admin = new pg.Client({ connectionString: base });
await admin.connect();
await admin.query(`create database ${dbName}`);

try {
  // 1 migrations
  const run = async (d = dir) => {
    /** @type {string[]} */
    const lines = [];
    await runMigrations({ connectionString: url, dir: d, log: (l) => lines.push(l) });
    return lines;
  };
  // Stage 1 runs the migrations before the device types one, so orgs can exist when it is applied (backfill case).
  const DEVICE_TYPES_VERSION = "20261124160000";
  stageDir = await mkdtemp(path.join(os.tmpdir(), "simap-schema-"));
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < DEVICE_TYPES_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  const first = await run(stageDir);
  check(
    "1 first run applies init",
    first.some((l) => l.includes("init")),
  );

  const c = new pg.Client({ connectionString: url });
  await c.connect();
  const rows = async (/** @type {string} */ sql, /** @type {unknown[]} */ params = []) =>
    (await c.query(sql, params)).rows;

  // orgs that exist before the device types migration: one with only a member, one with only a room
  const oldMemberOrg = randomUUID();
  const oldRoomOrg = randomUUID();
  const oldMember = (
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'old@simap.example', 'Old') returning id`,
      [oldMemberOrg, randomUUID()],
    )
  ).rows[0].id;
  // a device that exists before the lifecycle migration (OQ-45: it keeps its owner)
  const oldDevice = (
    await c.query(
      `insert into devices (org_id, name, type, inventory_number, owner_id) values ($1, 'Old device', 'laptop', 'OLD-1', $2) returning id`,
      [oldMemberOrg, oldMember],
    )
  ).rows[0].id;
  const oldRoom = (
    await c.query(
      `insert into rooms (org_id, code, name) values ($1, 'OLD-1', 'Old room') returning id`,
      [oldRoomOrg],
    )
  ).rows[0].id;
  // placements that exist before the map items migration (SIM-039.1): valid ones, undrawable ones, a legacy fixture
  const oldSeat = async (/** @type {number} */ seq, /** @type {string} */ key) =>
    (
      await c.query(
        `insert into seats (org_id, room_id, seq, code, tile_x, tile_y, tile_rotation, sprite_key)
         values ($1, $2, $3, $4, 0, 0, 90, $5) returning id`,
        [oldRoomOrg, oldRoom, seq, `OLD-1-0${seq}`, key],
      )
    ).rows[0].id;
  const oldSeatOk = await oldSeat(1, "desk.single");
  const oldSeatGone = await oldSeat(2, "gone.item");
  const oldFixture = async (/** @type {string} */ key) =>
    (
      await c.query(
        `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
         values ($1, $2, null, 3, 3, 0, $3) returning id`,
        [oldRoomOrg, oldRoom, key],
      )
    ).rows[0].id;
  const oldFixtureOk = await oldFixture("plant.large");
  const oldFixtureGone = await oldFixture("gone.item");
  const oldFixtureLegacy = (
    await c.query(
      `insert into layout_fixtures (org_id, room_id, kind, x, y, rotation, w, h)
       values ($1, $2, 'door', 1, 2, 90, 3, 4) returning id`,
      [oldRoomOrg, oldRoom],
    )
  ).rows[0].id;

  // Stage 2 (SIM-042): everything before the new built-in items migration, so an org seeded with 53 items exists
  // (one renamed so its name collides with a new default, one hidden, one deleted) when the backfill runs.
  const NEW_BUILTIN_VERSION = "20261126120000";
  const stage2Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < NEW_BUILTIN_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage2Lines.push(...(await run(stageDir)));
  const stage2Org = randomUUID();
  await c.query(
    `insert into members (org_id, sub, email, display_name) values ($1, $2, 'stage2@simap.example', 'Stage2')`,
    [stage2Org, randomUUID()],
  );
  const stage2Count = (
    await rows("select count(*)::int as n from map_items where org_id = $1", [stage2Org])
  )[0].n;
  await c.query(
    `update map_items set name = 'Clock Wall' where org_id = $1 and builtin_key = 'wall.top'`,
    [stage2Org],
  );
  await c.query(
    `update map_items set hidden = true where org_id = $1 and builtin_key = 'plant.small'`,
    [stage2Org],
  );
  await c.query(`delete from map_items where org_id = $1 and builtin_key = 'sofa'`, [stage2Org]);
  const stage2Snapshot = JSON.stringify(
    await rows("select * from map_items where org_id = $1 order by builtin_key", [stage2Org]),
  );

  // Stage 3 (GAME-020): everything before the character options, so index looks exist (as in production, where
  // they were stored before GAME-013) when the later run seeds the catalogs and then copies the looks.
  const CHARACTER_OPTIONS_VERSION = "20261204180000";
  const stage3Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < CHARACTER_OPTIONS_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage3Lines.push(...(await run(stageDir)));
  const copyOrg1 = randomUUID();
  const copyOrg2 = randomUUID();
  /** @type {Record<string, string>} */
  const copyMembers = {};
  const addIndexMember = async (
    /** @type {string} */ name,
    /** @type {string} */ orgId,
    /** @type {string | null} */ look,
    status = "active",
  ) => {
    const { rows: r } = await c.query(
      `insert into members (org_id, sub, email, display_name, status, pixel_look)
       values ($1, $2, $3, $4, $5, $6::jsonb) returning id`,
      [orgId, randomUUID(), `${name}@simap.example`, name, status, look],
    );
    copyMembers[name] = r[0].id;
  };
  await addIndexMember("c1a", copyOrg1, '{"skin":3,"hair":5,"style":3,"shirt":6}');
  await addIndexMember("c1b", copyOrg1, '{"skin":0,"hair":0,"style":1,"shirt":0}');
  await addIndexMember("c1c", copyOrg1, null);
  await addIndexMember("c1d", copyOrg1, '{"skin":0,"hair":0,"style":1,"shirt":0}', "deactivated");
  await addIndexMember("c2a", copyOrg2, '{"skin":1,"hair":2,"style":2,"shirt":3}');
  const copyBefore = await rows(
    "select id, pixel_look, updated_at from members where org_id = any($1) order by id",
    [[copyOrg1, copyOrg2]],
  );

  // Stage 4 (SIM-202): everything before the chat images migration, with chat rows that exist before it.
  const CHAT_IMAGES_VERSION = "20261211150000";
  const stage4Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < CHAT_IMAGES_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage4Lines.push(...(await run(stageDir)));
  const chatOrg = randomUUID();
  const chatMember = (
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'chat40@simap.example', 'Chat40') returning id`,
      [chatOrg, randomUUID()],
    )
  ).rows[0].id;
  const chatRoom = (
    await c.query(
      `insert into rooms (org_id, code, name) values ($1, 'CHAT40', 'Chat 40') returning id`,
      [chatOrg],
    )
  ).rows[0].id;
  const oldChatText = (
    await c.query(
      `insert into chat_message (org_id, room_id, author_id, body) values ($1, $2, $3, 'old text') returning id`,
      [chatOrg, chatRoom, chatMember],
    )
  ).rows[0].id;
  await c.query(
    `insert into chat_message (org_id, room_id, author_id, body, deleted_at, deleted_by, del_seq)
     values ($1, $2, $3, '', now(), 's', nextval('chat_message_del_seq'))`,
    [chatOrg, chatRoom, chatMember],
  );

  // Stage 5 (SIM-202): after the expand file and before the validate file, the window if the second file fails.
  const CHAT_IMAGES_VALIDATE_VERSION = "20261211150100";
  const stage5Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < CHAT_IMAGES_VALIDATE_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage5Lines.push(...(await run(stageDir)));
  /** Runs fn in a transaction that is always rolled back; returns null or { code, constraint } of the error. */
  const win = async (/** @type {() => Promise<unknown>} */ fn) => {
    await c.query("begin");
    try {
      await fn();
      await c.query("rollback");
      return null;
    } catch (err) {
      await c.query("rollback").catch(() => {});
      const e = /** @type {{ code?: string, constraint?: string }} */ (err);
      return { code: e.code, constraint: e.constraint };
    }
  };
  const winIns = (/** @type {string} */ body, /** @type {string} */ extra = "") =>
    c.query(
      `insert into chat_message (org_id, room_id, author_id, body${extra ? ", has_image" : ""})
       values ($1, $2, $3, $4${extra ? ", true" : ""})`,
      [chatOrg, chatRoom, chatMember, body],
    );
  const win1 = {
    oldRows: (
      await rows(`select has_image, request_id from chat_message where org_id = $1`, [chatOrg])
    ).every((r) => r.has_image === false && r.request_id === null),
    textInsert: await win(() => winIns("window text")),
    imageEmpty: await win(() => winIns("", "img")),
    imageBody: await win(() => winIns("x", "img")),
    unsend: await win(() =>
      c.query(
        `update chat_message set body = '', deleted_at = now(), deleted_by = 's', del_seq = nextval('chat_message_del_seq')
         where org_id = $1 and id = $2`,
        [chatOrg, oldChatText],
      ),
    ),
    unvalidated: (
      await rows(
        `select conname from pg_constraint where conrelid = 'chat_message'::regclass
         and conname in ('chat_message_body_v2_check', 'chat_message_request_check') and not convalidated`,
      )
    ).length,
  };

  // Stage 6 (SIM-214): before the lottery schema; two orgs with the old seed, one with a name that clashes with the
  // new kiosk row, and rows the previous image writes (an old-kind notification, a grant).
  const LOTTERY_VERSION = "20261216110000";
  const stage6Lines = [];
  for (const f of (await readdir(dir)).filter((n) => n.endsWith(".sql") && n < LOTTERY_VERSION)) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage6Lines.push(...(await run(stageDir)));
  const kioskClashOrg = randomUUID();
  const kioskPlainOrg = randomUUID();
  const kioskOldIds = {};
  for (const org of [kioskClashOrg, kioskPlainOrg]) {
    const memberId = (
      await c.query(
        `insert into members (org_id, sub, email, display_name) values ($1, $2, 'kiosk@simap.example', 'Kiosk') returning id`,
        [org, randomUUID()],
      )
    ).rows[0].id;
    await c.query(
      `insert into notifications (org_id, member_id, kind, entity_type, entity_id)
       values ($1, $2, 'seat_assigned', 'seat', $3)`,
      [org, memberId, randomUUID()],
    );
    await c.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, earn_month)
       values ($1, $2, 5, 'grant', 'stage6', 'because', 'system', '2000-01-01')`,
      [org, memberId],
    );
    kioskOldIds[org] = memberId;
  }
  await c.query(
    `update map_items set name = 'Kiosk  Lottery' where org_id = $1 and builtin_key = 'plant.small'`,
    [kioskClashOrg],
  );

  // Stage 7 (GAME-037): before the pets migration. An org the previous image seeded (7 clothing items) with edits
  // made at that version: a hidden, renamed `casual` and a priced `glasses`, whose rows must survive unchanged.
  const PETS_VERSION = "20261216120000";
  const stage7Lines = [];
  for (const f of (await readdir(dir)).filter((n) => n.endsWith(".sql") && n < PETS_VERSION)) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage7Lines.push(...(await run(stageDir)));
  const petOldOrg = randomUUID();
  await c.query(
    `insert into members (org_id, sub, email, display_name) values ($1, $2, 'pet-old@simap.example', 'PetOld')`,
    [petOldOrg, randomUUID()],
  );
  await c.query(
    `update wardrobe_items set hidden = true, name = 'Casual kept' where org_id = $1 and builtin_key = 'casual'`,
    [petOldOrg],
  );
  await c.query(
    `update wardrobe_items set price = 40 where org_id = $1 and builtin_key = 'glasses'`,
    [petOldOrg],
  );
  const petOldSnapshot = JSON.stringify(
    await rows(`select * from wardrobe_items where org_id = $1 order by builtin_key`, [petOldOrg]),
  );

  // Stage 8 (SIM-224): before the kiosk widening. Orgs seeded with the 1 x 1 kiosk row: one with a kiosk at x 2 whose
  // new right tile overlaps a jukebox at x 3, one with a kiosk on the last column of a 5-wide room.
  const KIOSK_WIDE_VERSION = "20261217100000";
  const stage8Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < KIOSK_WIDE_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage8Lines.push(...(await run(stageDir)));
  const wideOverlapOrg = randomUUID();
  const wideEdgeOrg = randomUUID();
  const wideRooms = {};
  for (const [org, gridW, kioskX] of [
    [wideOverlapOrg, 10, 2],
    [wideEdgeOrg, 5, 4],
  ]) {
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'wide@simap.example', 'Wide')`,
      [org, randomUUID()],
    );
    const roomId = (
      await c.query(
        `insert into rooms (org_id, code, name, grid_w, grid_h) values ($1, 'WIDE', 'Wide', $2, 6) returning id`,
        [org, gridW],
      )
    ).rows[0].id;
    wideRooms[org] = roomId;
    await c.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, $3, 1, 0, 'kiosk.lottery')`,
      [org, roomId, kioskX],
    );
  }
  await c.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, 3, 1, 0, 'jukebox')`,
    [wideOverlapOrg, wideRooms[wideOverlapOrg]],
  );
  const wideBefore = {
    kioskRows: (
      await rows(
        `select w, h from map_items where builtin_key = 'kiosk.lottery' and org_id in ($1, $2)`,
        [wideOverlapOrg, wideEdgeOrg],
      )
    ).map((r) => `${r.w}x${r.h}`),
    others: JSON.stringify(
      await rows(
        `select builtin_key, name, w, h, hidden from map_items
          where org_id = $1 and builtin_key <> 'kiosk.lottery' order by builtin_key`,
        [wideOverlapOrg],
      ),
    ),
    versions: Object.fromEntries(
      await Promise.all(
        Object.entries(wideRooms).map(async ([org, id]) => [
          org,
          (
            await rows("select layout_version from rooms where org_id = $1 and id = $2", [org, id])
          )[0].layout_version,
        ]),
      ),
    ),
  };

  // Stage 9 (SIM-226): before the lobby expand. Presence rows in two rooms and two orgs, written with the old
  // shape (no room_id column yet); the migration must backfill room_id from each row's seat.
  const LOBBY_EXPAND_VERSION = "20261217120000";
  const stage9Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < LOBBY_EXPAND_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage9Lines.push(...(await run(stageDir)));
  const lobbyOrgs = [randomUUID(), randomUUID()];
  /** @type {{ presenceId: string, seatId: string, roomId: string }[]} */
  const lobbyBefore = [];
  for (const [i, org] of lobbyOrgs.entries()) {
    const memberId = (
      await c.query(
        `insert into members (org_id, sub, email, display_name) values ($1, $2, 'lobby@simap.example', 'Lobby') returning id`,
        [org, randomUUID()],
      )
    ).rows[0].id;
    const nRooms = i === 0 ? 2 : 1;
    for (let r = 1; r <= nRooms; r++) {
      const roomId = (
        await c.query(`insert into rooms (org_id, code, name) values ($1, $2, $2) returning id`, [
          org,
          `LB${r}`,
        ])
      ).rows[0].id;
      const seatId = (
        await c.query(
          `insert into seats (org_id, room_id, seq, code) values ($1, $2, 1, $3) returning id`,
          [org, roomId, `LB${r}-1`],
        )
      ).rows[0].id;
      const presenceId = (
        await c.query(
          `insert into presence (org_id, member_id, seat_id, work_date, checked_in_at, source)
           values ($1, $2, $3, $4::date, '2026-12-01T03:00:00Z', 'self') returning id`,
          [org, memberId, seatId, `2026-12-0${r}`],
        )
      ).rows[0].id;
      lobbyBefore.push({ presenceId, seatId, roomId });
    }
  }

  // Stage 10 (GAME-045): before the 3 extra pets. petMoreOrg (4 starters, a hidden renamed shiba), snakeOrg (plus a
  // hand-inserted, edited `snake` pet) and unmarkedOrg (no pets, marker null).
  const PETS_MORE_VERSION = "20261217140000";
  const stage10Lines = [];
  for (const f of (await readdir(dir)).filter((n) => n.endsWith(".sql") && n < PETS_MORE_VERSION)) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage10Lines.push(...(await run(stageDir)));
  const [petMoreOrg, snakeOrg, unmarkedOrg] = [randomUUID(), randomUUID(), randomUUID()];
  for (const org of [petMoreOrg, snakeOrg, unmarkedOrg]) {
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'pet-more@simap.example', 'PetMore')`,
      [org, randomUUID()],
    );
  }
  for (const org of [petMoreOrg, snakeOrg]) {
    await c.query(
      `update wardrobe_items set hidden = true, name = 'Rex' where org_id = $1 and builtin_key = 'shiba'`,
      [org],
    );
  }
  await c.query(
    `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
     values ($1, 'pet', 'snake', 'Python', false, 50, 9, true)`,
    [snakeOrg],
  );
  await c.query(`delete from wardrobe_items where org_id = $1 and slot = 'pet'`, [unmarkedOrg]);
  await c.query(`update character_option_catalogs set pets_seeded_at = null where org_id = $1`, [
    unmarkedOrg,
  ]);
  const petRows = (/** @type {string} */ org, /** @type {string} */ extra = "") =>
    rows(
      `select * from wardrobe_items where org_id = $1 and slot = 'pet' ${extra} order by builtin_key`,
      [org],
    );
  const petMoreSnapshot = JSON.stringify(await petRows(petMoreOrg));
  const snakeSnapshot = JSON.stringify(await petRows(snakeOrg, "and builtin_key = 'snake'"));
  const snakeOtherSnapshot = JSON.stringify(await petRows(snakeOrg, "and builtin_key <> 'snake'"));

  // Stage 11 (SIM-234): before lottery_any_order. An org with a settings row, a settled exact draw (a won and a lost
  // ticket) and an open draw with an active ticket, all written with the previous image's SQL.
  const ANY_ORDER_VERSION = "20261217160000";
  const stage11Lines = [];
  for (const f of (await readdir(dir)).filter((n) => n.endsWith(".sql") && n < ANY_ORDER_VERSION)) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage11Lines.push(...(await run(stageDir)));
  const s11Org = randomUUID();
  const s11Member = (
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'any-order@simap.example', 'AnyOrder') returning id`,
      [s11Org, randomUUID()],
    )
  ).rows[0].id;
  await c.query(`insert into lottery_settings (org_id) values ($1)`, [s11Org]);
  const s11Draw = async (/** @type {number} */ no) =>
    (
      await c.query(
        `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, seed_added,
                                    carry_in, commitment, number, salt)
         values ($1, $2, $3, $4, $5, 10, 0, 0, $6, 7, $7) returning id`,
        [
          s11Org,
          no,
          `2026-12-1${no}T00:00:00Z`,
          `2026-12-1${no}T03:59:00Z`,
          `2026-12-1${no}T04:00:00Z`,
          Buffer.alloc(32),
          Buffer.alloc(16),
        ],
      )
    ).rows[0].id;
  const s11Ticket = async (/** @type {string} */ drawId, /** @type {number} */ number) => {
    const id = randomUUID();
    const ledgerId = (
      await c.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
         values ($1, $2, -10, 'lottery_ticket', $3, 'system', '2000-01-01') returning id`,
        [s11Org, s11Member, id],
      )
    ).rows[0].id;
    await c.query(
      `insert into lottery_tickets (id, org_id, draw_id, member_id, number, price_paid, request_id, ledger_id)
       values ($1, $2, $3, $4, $5, 10, $6, $7)`,
      [id, s11Org, drawId, s11Member, number, randomUUID(), ledgerId],
    );
    return id;
  };
  // The previous image's settle SQL (settle.ts), reused by section 47.
  const prevDrawSettle = (/** @type {string} */ org, /** @type {string} */ id) =>
    c.query(
      `update lottery_draws set status = 'settled', jackpot = $3, winning_ticket_count = $4, prize_per_ticket = $5,
         remainder_out = $6, settled_at = $2, carry_in = $7, seed_added = $8
       where org_id = $1 and id = $9 and status = 'open' returning id`,
      [org, "2026-12-20T00:00:00Z", 10, 0, 0, 10, 0, 0, id],
    );
  const prevTicketSettle = (
    /** @type {string} */ org,
    /** @type {string} */ drawId,
    /** @type {number} */ n,
  ) =>
    c.query(
      `update lottery_tickets set status = case when number = $3 then 'won' else 'lost' end
       where org_id = $1 and draw_id = $2 and status = 'active'`,
      [org, drawId, n],
    );
  const s11Settled = await s11Draw(1);
  await s11Ticket(s11Settled, 7);
  await s11Ticket(s11Settled, 5);
  await prevDrawSettle(s11Org, s11Settled);
  await prevTicketSettle(s11Org, s11Settled, 7);
  const s11Open = await s11Draw(2);
  await s11Ticket(s11Open, 7);

  // Stage 12 (SIM-243): before lottery_interval_minutes. Settings rows written by the previous image (hours only).
  const INTERVAL_MINUTES_VERSION = "20261217170000";
  const stage12Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < INTERVAL_MINUTES_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage12Lines.push(...(await run(stageDir)));
  /** @type {[string, number][]} */
  const s12Orgs = [
    [randomUUID(), 4],
    [randomUUID(), 1],
    [randomUUID(), 8],
    [randomUUID(), 24],
  ];
  await c.query(`insert into lottery_settings (org_id) values ($1)`, [s12Orgs[0][0]]);
  for (const [org, hours] of s12Orgs.slice(1)) {
    await c.query(`insert into lottery_settings (org_id, draw_interval_hours) values ($1, $2)`, [
      org,
      hours,
    ]);
  }

  // Stage 13 (GAME-048): before the Chibi boy and Coat boy. boyOrg (7 pets, a hidden renamed shiba), coatOrg (7 pets plus a
  // hand-inserted, edited `coat_boy`) and unmarkedOrg2 (no pets, marker null).
  const PETS_BOYS_VERSION = "20261217180000";
  const stage13Lines = [];
  for (const f of (await readdir(dir)).filter((n) => n.endsWith(".sql") && n < PETS_BOYS_VERSION)) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage13Lines.push(...(await run(stageDir)));
  const [boyOrg, coatOrg, unmarkedOrg2] = [randomUUID(), randomUUID(), randomUUID()];
  for (const org of [boyOrg, coatOrg, unmarkedOrg2]) {
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'pet-boys@simap.example', 'PetBoys')`,
      [org, randomUUID()],
    );
  }
  for (const org of [boyOrg, coatOrg]) {
    await c.query(
      `update wardrobe_items set hidden = true, name = 'Rex' where org_id = $1 and builtin_key = 'shiba'`,
      [org],
    );
  }
  await c.query(
    `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
     values ($1, 'pet', 'coat_boy', 'Trench', false, 50, 9, true)`,
    [coatOrg],
  );
  await c.query(`delete from wardrobe_items where org_id = $1 and slot = 'pet'`, [unmarkedOrg2]);
  await c.query(`update character_option_catalogs set pets_seeded_at = null where org_id = $1`, [
    unmarkedOrg2,
  ]);
  const boyOrgSnapshot = JSON.stringify(await petRows(boyOrg));
  const coatSnapshot = JSON.stringify(await petRows(coatOrg, "and builtin_key = 'coat_boy'"));
  const coatOtherSnapshot = JSON.stringify(await petRows(coatOrg, "and builtin_key <> 'coat_boy'"));

  // Stage 14 (SIM-247.1): before lottery_interval_contract. NULL-minute rows (only possible before the contract) and a set value.
  const INTERVAL_CONTRACT_VERSION = "20261217200000";
  const stage14Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < INTERVAL_CONTRACT_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage14Lines.push(...(await run(stageDir)));
  const s14Orgs = [randomUUID(), randomUUID(), randomUUID()];
  await c.query(`insert into lottery_settings (org_id) values ($1)`, [s14Orgs[0]]);
  await c.query(`insert into lottery_settings (org_id, draw_interval_hours) values ($1, 6)`, [
    s14Orgs[1],
  ]);
  await c.query(`insert into lottery_settings (org_id, draw_interval_minutes) values ($1, 90)`, [
    s14Orgs[2],
  ]);

  // Stage 15 (GAME-051): before the White snake. whiteOrg (9 pets, a hidden renamed shiba), whiteEditOrg (9 pets plus a
  // hand-inserted, edited `snake_white`) and unmarkedOrg3 (no pets, marker null).
  const PETS_SNAKE_WHITE_VERSION = "20261218120000";
  const stage15Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < PETS_SNAKE_WHITE_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage15Lines.push(...(await run(stageDir)));
  const [whiteOrg, whiteEditOrg, unmarkedOrg3] = [randomUUID(), randomUUID(), randomUUID()];
  for (const org of [whiteOrg, whiteEditOrg, unmarkedOrg3]) {
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'pet-white@simap.example', 'PetWhite')`,
      [org, randomUUID()],
    );
  }
  for (const org of [whiteOrg, whiteEditOrg]) {
    await c.query(
      `update wardrobe_items set hidden = true, name = 'Rex' where org_id = $1 and builtin_key = 'shiba'`,
      [org],
    );
  }
  await c.query(
    `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
     values ($1, 'pet', 'snake_white', 'Pearl', false, 50, 10, true)`,
    [whiteEditOrg],
  );
  await c.query(`delete from wardrobe_items where org_id = $1 and slot = 'pet'`, [unmarkedOrg3]);
  await c.query(`update character_option_catalogs set pets_seeded_at = null where org_id = $1`, [
    unmarkedOrg3,
  ]);
  const whiteOrgSnapshot = JSON.stringify(await petRows(whiteOrg));
  const whiteEditSnapshot = JSON.stringify(
    await petRows(whiteEditOrg, "and builtin_key = 'snake_white'"),
  );
  const whiteEditOtherSnapshot = JSON.stringify(
    await petRows(whiteEditOrg, "and builtin_key <> 'snake_white'"),
  );

  // Stage 16 (GAME-053): before the Chibi girl, Dress girl and Suit boy. girlOrg (10 pets, a hidden renamed shiba),
  // girlEditOrg (the same plus a hand-inserted, edited `dress_girl`) and unmarkedOrg4 (no pets, marker null).
  const PETS_GIRLS_SUIT_VERSION = "20261222100000";
  const stage16Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < PETS_GIRLS_SUIT_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage16Lines.push(...(await run(stageDir)));
  const [girlOrg, girlEditOrg, unmarkedOrg4] = [randomUUID(), randomUUID(), randomUUID()];
  for (const org of [girlOrg, girlEditOrg, unmarkedOrg4]) {
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'pet-girl@simap.example', 'PetGirl')`,
      [org, randomUUID()],
    );
  }
  for (const org of [girlOrg, girlEditOrg]) {
    await c.query(
      `update wardrobe_items set hidden = true, name = 'Rex' where org_id = $1 and builtin_key = 'shiba'`,
      [org],
    );
  }
  await c.query(
    `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
     values ($1, 'pet', 'dress_girl', 'Rosa', false, 50, 13, true)`,
    [girlEditOrg],
  );
  await c.query(`delete from wardrobe_items where org_id = $1 and slot = 'pet'`, [unmarkedOrg4]);
  await c.query(`update character_option_catalogs set pets_seeded_at = null where org_id = $1`, [
    unmarkedOrg4,
  ]);
  const girlOrgSnapshot = JSON.stringify(await petRows(girlOrg));
  const girlEditSnapshot = JSON.stringify(
    await petRows(girlEditOrg, "and builtin_key = 'dress_girl'"),
  );
  const girlEditOtherSnapshot = JSON.stringify(
    await petRows(girlEditOrg, "and builtin_key <> 'dress_girl'"),
  );

  // Stage 17 (GAME-056): before the six D237 pets. critterOrg (13 pets, a hidden renamed shiba),
  // critterEditOrg (the same plus a hand-inserted, edited `bell_cat`) and unmarkedOrg5 (no pets, marker null).
  const PETS_SIX_VERSION = "20261223100000";
  const stage17Lines = [];
  for (const f of (await readdir(dir)).filter((n) => n.endsWith(".sql") && n < PETS_SIX_VERSION)) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage17Lines.push(...(await run(stageDir)));
  const [critterOrg, critterEditOrg, unmarkedOrg5] = [randomUUID(), randomUUID(), randomUUID()];
  for (const org of [critterOrg, critterEditOrg, unmarkedOrg5]) {
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'pet-critter@simap.example', 'PetCritter')`,
      [org, randomUUID()],
    );
  }
  for (const org of [critterOrg, critterEditOrg]) {
    await c.query(
      `update wardrobe_items set hidden = true, name = 'Rex' where org_id = $1 and builtin_key = 'shiba'`,
      [org],
    );
  }
  await c.query(
    `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
     values ($1, 'pet', 'bell_cat', 'Mimi', false, 50, 19, true)`,
    [critterEditOrg],
  );
  await c.query(`delete from wardrobe_items where org_id = $1 and slot = 'pet'`, [unmarkedOrg5]);
  await c.query(`update character_option_catalogs set pets_seeded_at = null where org_id = $1`, [
    unmarkedOrg5,
  ]);
  const critterOrgSnapshot = JSON.stringify(await petRows(critterOrg));
  const critterEditSnapshot = JSON.stringify(
    await petRows(critterEditOrg, "and builtin_key = 'bell_cat'"),
  );
  const critterEditOtherSnapshot = JSON.stringify(
    await petRows(critterEditOrg, "and builtin_key <> 'bell_cat'"),
  );

  // Stage 18 (GAME-058): before the Tết clothing. tetOrg (7 clothing items, a hidden renamed casual), tetEditOrg (the
  // same plus a hand-inserted, edited `ao-dai-red`) and unmarkedOrg6 (no clothing, marker null).
  const TET_CLOTHING_VERSION = "20261228100000";
  const stage18Lines = [];
  for (const f of (await readdir(dir)).filter(
    (n) => n.endsWith(".sql") && n < TET_CLOTHING_VERSION,
  )) {
    await copyFile(path.join(dir, f), path.join(stageDir, f));
  }
  stage18Lines.push(...(await run(stageDir)));
  const [tetOrg, tetEditOrg, unmarkedOrg6] = [randomUUID(), randomUUID(), randomUUID()];
  for (const org of [tetOrg, tetEditOrg, unmarkedOrg6]) {
    await c.query(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'tet@simap.example', 'Tet')`,
      [org, randomUUID()],
    );
  }
  for (const org of [tetOrg, tetEditOrg]) {
    await c.query(
      `update wardrobe_items set hidden = true, name = 'Kept' where org_id = $1 and builtin_key = 'casual'`,
      [org],
    );
  }
  await c.query(
    `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
     values ($1, 'outfit', 'ao-dai-red', 'Lucky', false, 50, 9, true)`,
    [tetEditOrg],
  );
  await c.query(`delete from wardrobe_items where org_id = $1 and slot <> 'pet'`, [unmarkedOrg6]);
  await c.query(
    `update character_option_catalogs set wardrobe_seeded_at = null where org_id = $1`,
    [unmarkedOrg6],
  );
  const tetSnapshots = new Map();
  for (const org of [tetOrg, tetEditOrg])
    tetSnapshots.set(
      org,
      await rows(`select * from wardrobe_items where org_id = $1 order by id`, [org]),
    );

  const laterOnly = [
    ...stage4Lines,
    ...stage5Lines,
    ...stage6Lines,
    ...stage7Lines,
    ...stage8Lines,
    ...stage9Lines,
    ...stage10Lines,
    ...stage11Lines,
    ...stage12Lines,
    ...stage13Lines,
    ...stage14Lines,
    ...stage15Lines,
    ...stage16Lines,
    ...stage17Lines,
    ...stage18Lines,
    ...(await run()),
  ];
  const later = [...stage2Lines, ...stage3Lines, ...laterOnly];
  check("1 stage 2 org was seeded with 53 map items", stage2Count === 53);
  check(
    "1 stage 3 applies map_items_new_builtin",
    stage3Lines.some((l) => l.includes("map_items_new_builtin")),
  );
  check(
    "1 stage 3: looks stored before character options exist",
    copyBefore.filter((m) => m.pixel_look !== null).length === 4,
  );
  check(
    "1 later run applies character_options, wardrobe_items, members_pixel_look_copy",
    ["character_options", "wardrobe_items", "members_pixel_look_copy"].every((n) =>
      laterOnly.some((l) => l.includes(n)),
    ),
  );
  check(
    "1 later run applies lobby_expand",
    laterOnly.some((l) => l.includes("lobby_expand")),
  );
  check(
    "1 later run applies lobby_contract_check, lobby_contract",
    ["lobby_contract_check", "lobby_contract"].every((n) => laterOnly.some((l) => l.includes(n))),
  );
  check(
    "1 stage 9: presence rows before lobby_expand get room_id from their seat",
    lobbyBefore.length === 3 &&
      (
        await Promise.all(
          lobbyBefore.map(async (b) => {
            const r = await rows(`select room_id, seat_id from presence where id = $1`, [
              b.presenceId,
            ]);
            return r.length === 1 && r[0].room_id === b.roomId && r[0].seat_id === b.seatId;
          }),
        )
      ).every(Boolean),
  );
  check(
    "1 later run applies lottery_any_order",
    laterOnly.some((l) => l.includes("lottery_any_order")),
  );
  check(
    "1 later run applies wardrobe_pets_boys",
    laterOnly.some((l) => l.includes("wardrobe_pets_boys")),
  );
  check(
    "1 later run applies wardrobe_pets_snake_white",
    laterOnly.some((l) => l.includes("wardrobe_pets_snake_white")),
  );
  check(
    "1 later run applies wardrobe_pets_girls_suit",
    laterOnly.some((l) => l.includes("wardrobe_pets_girls_suit")),
  );
  check(
    "1 later run applies wardrobe_pets_six",
    laterOnly.some((l) => l.includes("wardrobe_pets_six")),
  );
  check(
    "1 later run applies wardrobe_tet_clothing",
    laterOnly.some((l) => l.includes("wardrobe_tet_clothing")),
  );
  check(
    "1 later run applies lottery_interval_contract",
    laterOnly.some((l) => l.includes("lottery_interval_contract")),
  );
  check(
    "1 later run applies lottery_interval_minutes",
    laterOnly.some((l) => l.includes("lottery_interval_minutes")),
  );
  check(
    "1 later run applies lottery_schema",
    laterOnly.some((l) => l.includes("lottery_schema")),
  );
  check(
    "1 later run applies members_photo",
    later.some((l) => l.includes("members_photo")),
  );
  check(
    "1 later run applies device_types",
    later.some((l) => l.includes("device_types")),
  );
  check(
    "1 later run applies device_type_sprite",
    later.some((l) => l.includes("device_type_sprite")),
  );
  check(
    "1 later run applies map_items",
    later.some((l) => l.includes("map_items")),
  );
  check(
    "1 later run applies presence",
    later.some((l) => l.includes("presence")),
  );
  check(
    "1 later run applies member_sync",
    later.some((l) => l.includes("member_sync")),
  );
  check(
    "1 later run applies room_chat",
    later.some((l) => l.includes("room_chat")),
  );
  check(
    "1 later run applies seat_sets",
    later.some((l) => l.includes("seat_sets")),
  );
  check(
    "1 later run applies seat_set_art",
    later.some((l) => l.includes("seat_set_art")),
  );
  check(
    "1 later run applies org_settings",
    later.some((l) => l.includes("org_settings")),
  );
  check(
    "1 later run applies org_settings_effects",
    later.some((l) => l.includes("org_settings_effects")),
  );
  check(
    "1 later run applies org_settings_maintenance",
    later.some((l) => l.includes("org_settings_maintenance")),
  );
  check(
    "1 later run applies music",
    later.some((l) => l.includes("music")),
  );
  check(
    "1 later run applies points_ledger",
    later.some((l) => l.includes("points_ledger")),
  );
  check(
    "1 later run applies missions",
    later.some((l) => l.includes("missions")),
  );
  check(
    "1 later run applies announcements",
    later.some((l) => l.includes("announcements")),
  );
  check(
    "1 later run applies music_track_tombstone",
    later.some((l) => l.includes("music_track_tombstone")),
  );
  check(
    "1 later run applies wardrobe_shop",
    later.some((l) => l.includes("wardrobe_shop")),
  );
  check(
    "1 later run applies points_music_costs",
    later.some((l) => l.includes("points_music_costs")),
  );
  check(
    "1 stage 5 applies chat_images",
    stage5Lines.some((l) => l.includes("chat_images")),
  );
  check(
    "1 later run applies chat_images_validate",
    laterOnly.some((l) => l.includes("chat_images_validate")),
  );
  check(
    "1 later run applies org_ai_settings",
    laterOnly.some((l) => l.includes("org_ai_settings")),
  );
  check(
    "1 later run applies ai_layout_runs",
    laterOnly.some((l) => l.includes("ai_layout_runs")),
  );
  check(
    "1 later run applies ai_call_log",
    laterOnly.some((l) => l.includes("ai_call_log")),
  );
  check(
    "1 later run applies room_plan_image",
    laterOnly.some((l) => l.includes("room_plan_image")),
  );
  check(
    "1 later run applies ai_layout_runs_image",
    laterOnly.some((l) => l.includes("ai_layout_runs_image") && !l.includes("validate")),
  );
  check(
    "1 later run applies ai_layout_runs_image_validate",
    laterOnly.some((l) => l.includes("ai_layout_runs_image_validate")),
  );
  const second = await run();
  check("1 second run is up to date", second.length === 1 && second[0] === "up to date");

  // 2 catalogue (R6)
  const noOrg = await rows(`
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'schema_migrations'
      and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id'
                      and a.attnotnull and not a.attisdropped)`);
  check("2 every table has org_id not null", noOrg.length === 0);
  const badFk = await rows(`
    select con.conname from pg_constraint con
    join pg_class c on c.oid = con.conrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and con.contype = 'f'
      and not ((select attname from pg_attribute where attrelid = con.conrelid and attnum = con.conkey[1]) = 'org_id'
           and (select attname from pg_attribute where attrelid = con.confrelid and attnum = con.confkey[1]) = 'org_id')`);
  check("2 every FK includes org_id on both sides", badFk.length === 0);
  const badUnique = await rows(`
    select ic.relname from pg_index i
    join pg_class ic on ic.oid = i.indexrelid join pg_class t on t.oid = i.indrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and i.indisunique and not i.indisprimary and t.relname <> 'schema_migrations'
      and ic.relname <> 'push_subscriptions_endpoint_key' -- global on purpose (A1, SIM-102.1; see 16c)
      and coalesce((select attname from pg_attribute a where a.attrelid = t.oid and a.attnum = i.indkey[0]), '') <> 'org_id'`);
  check("2 every unique key/index except the id PK includes org_id", badUnique.length === 0);

  // Seed (5) twice and count.
  const counts = async () =>
    (
      await Promise.all(
        [
          "groups",
          "projects",
          "members",
          "rooms",
          "seats",
          "devices",
          "seat_requests",
          "layout_fixtures",
          "invitations",
          "audit_log",
          "device_types",
          "device_type_catalogs",
          "map_items",
          "map_item_catalogs",
          "seat_sets",
        ].map(async (t) => (await rows(`select count(*)::int as n from ${t}`))[0].n),
      )
    ).join(",");
  const seed = async () => {
    await c.query("begin");
    try {
      await seedDev(c);
      await c.query("commit");
    } catch (err) {
      await c.query("rollback").catch(() => {});
      throw err;
    }
  };
  await seed();
  const afterFirst = await counts();
  await seed();
  check(
    "5 seed is idempotent",
    afterFirst === (await counts()) && afterFirst.split(",").every((n) => Number(n) > 0),
  );

  /**
   * Runs fn in a transaction and returns null on success or { code, constraint } of the first error
   * (deferred triggers raise at COMMIT). With commit=false the transaction is rolled back after fn succeeds.
   */
  const tx = async (/** @type {() => Promise<void>} */ fn, commit = true) => {
    await c.query("begin");
    try {
      await fn();
      await c.query(commit ? "commit" : "rollback");
      return null;
    } catch (err) {
      await c.query("rollback").catch(() => {});
      const e = /** @type {{ code?: string, constraint?: string }} */ (err);
      return { code: e.code, constraint: e.constraint };
    }
  };
  const refused = (
    /** @type {{ code?: string, constraint?: string } | null} */ r,
    /** @type {string} */ code,
    /** @type {string | undefined} */ constraint,
  ) => r !== null && r.code === code && (constraint === undefined || r.constraint === constraint);

  const [A, B] = SEED_ORGS;
  const a = seedRows(A);
  const roomA = a.uid("5", 1);
  const seatA = a.uid("6", 11); // occupied by member 1, holds the primary device
  const freeSeatA = a.uid("6", 12);
  const [m1, m2, m3] = a.members;
  const q =
    (/** @type {string} */ sql, /** @type {unknown[]} */ p = []) =>
    async () => {
      await c.query(sql, p);
    };
  const newDevice = (
    /** @type {string} */ inv,
    /** @type {string} */ owner,
    /** @type {string | null} */ seat,
    /** @type {string} */ role,
    /** @type {string | null} */ mac = null,
  ) =>
    q(
      `insert into devices (org_id, name, type, inventory_number, owner_id, seat_id, role, mac)
       values ($1, 'd', 't', $2, $3, $4, $5, $6)`,
      [A.org, inv, owner, seat, role, mac],
    );

  // 2 behavioural: no cross-org references
  check(
    "2 cross-org seat→room FK refused (23503)",
    refused(
      await tx(
        q(`insert into seats (org_id, room_id, seq, code) values ($1, $2, 9, 'X-09')`, [
          B.org,
          roomA,
        ]),
      ),
      "23503",
      undefined,
    ),
  );
  check(
    "2 cross-org device→owner FK refused (23503)",
    refused(
      await tx(
        q(
          `insert into devices (org_id, name, type, inventory_number, owner_id) values ($1, 'd', 't', 'X-1', $2)`,
          [B.org, m1.id],
        ),
      ),
      "23503",
      undefined,
    ),
  );

  // 3 one primary per seat
  check(
    "3 second primary device on a seat refused (23505 devices_one_primary_per_seat)",
    refused(
      await tx(newDevice("T-DUP", m1.id, seatA, "primary")),
      "23505",
      "devices_one_primary_per_seat",
    ),
  );

  // 4 codes unique per org
  const sameCode = async (/** @type {string} */ table, /** @type {string} */ code) =>
    (await rows(`select count(*)::int as n from ${table} where code = $1`, [code]))[0].n === 2;
  check("4 same room code in two orgs accepted", await sameCode("rooms", "C302"));
  check(
    "4 duplicate room code in one org refused (23505)",
    refused(
      await tx(q(`insert into rooms (org_id, code, name) values ($1, 'C302', 'n')`, [A.org])),
      "23505",
      "rooms_org_code_key",
    ),
  );
  check("4 same seat code in two orgs accepted", await sameCode("seats", "C302-01"));
  check(
    "4 duplicate seat code in one org refused (23505)",
    refused(
      await tx(
        q(`insert into seats (org_id, room_id, seq, code) values ($1, $2, 9, 'C302-01')`, [
          A.org,
          roomA,
        ]),
      ),
      "23505",
      "seats_org_code_key",
    ),
  );

  // 6 invariant 3 and 8
  check(
    "6 primary device owned by a non-occupant refused at commit (23514)",
    refused(
      await tx(newDevice("T-P1", m2.id, freeSeatA, "primary")),
      "23514",
      "devices_primary_owner_is_occupant",
    ),
  );
  check(
    "6 occupant change without demote refused at commit (23514)",
    refused(
      await tx(q(`update seats set occupant_id = $1 where id = $2`, [m2.id, seatA])),
      "23514",
      "devices_primary_owner_is_occupant",
    ),
  );
  const changeWithDemote = async () => {
    await c.query(`update seats set occupant_id = $1 where id = $2`, [m2.id, seatA]);
    await c.query(`update devices set role = 'secondary' where seat_id = $1 and role = 'primary'`, [
      seatA,
    ]);
  };
  check(
    "6 occupant change with demote in the same transaction accepted",
    (await tx(changeWithDemote)) === null,
  );
  check(
    "6 primary device without a seat refused (23514)",
    refused(
      await tx(newDevice("T-P2", m1.id, null, "primary")),
      "23514",
      "devices_primary_needs_seat_check",
    ),
  );

  // 7 seat shape
  check(
    "7 seats has no status column",
    (
      await rows(
        `select 1 from information_schema.columns where table_name = 'seats' and column_name = 'status'`,
      )
    ).length === 0,
  );
  check(
    "7 reason without cannot_seat refused (23514)",
    refused(
      await tx(
        q(
          `insert into seats (org_id, room_id, seq, code, cannot_seat_reason) values ($1, $2, 9, 'C302-09', 'r')`,
          [A.org, roomA],
        ),
      ),
      "23514",
      "seats_cannot_seat_reason_check",
    ),
  );
  check(
    "7 seq <= 0 refused (23514)",
    refused(
      await tx(
        q(`insert into seats (org_id, room_id, seq, code) values ($1, $2, 0, 'C302-00')`, [
          A.org,
          roomA,
        ]),
      ),
      "23514",
      "seats_seq_check",
    ),
  );

  // 8 tile layout (SIM-015.1)
  const insSeat = (/** @type {string} */ cols, /** @type {string} */ vals, seq = 90) =>
    q(
      `insert into seats (org_id, room_id, seq, code${cols}) values ($1, $2, ${seq}, 'C302-90'${vals})`,
      [A.org, roomA],
    );
  const insFixture = (
    /** @type {string} */ kind,
    /** @type {string} */ cols,
    /** @type {string} */ vals,
  ) =>
    q(
      `insert into layout_fixtures (org_id, room_id, kind${cols}) values ($1, $2, ${kind}${vals})`,
      [A.org, roomA],
    );
  const seatTile = ", tile_x, tile_y, tile_rotation, sprite_key";
  check(
    "8 old-shape room, seat and fixture inserts still work",
    (await tx(async () => {
      await c.query(`insert into rooms (org_id, code, name) values ($1, 'C8-OLD', 'old')`, [A.org]);
      await insSeat("", "")();
      await insFixture("'door'", ", x, y, rotation, w, h", ", 1, 2, 90, 3, 4")();
    }, false)) === null,
  );
  check(
    "8 partial seat placement refused (23514)",
    refused(await tx(insSeat(", tile_x, tile_y", ", 1, 1")), "23514", "seats_tile_placement_check"),
  );
  check(
    "8 partial fixture placement refused (23514)",
    refused(
      await tx(insFixture("'door'", ", tile_x, sprite_key", ", 1, 'door'")),
      "23514",
      "layout_fixtures_tile_placement_check",
    ),
  );
  check(
    "8 full seat placement accepted",
    (await tx(insSeat(seatTile, ", 1, 2, 90, 'desk.single'"), false)) === null,
  );
  check(
    "8 seat bad rotation refused (23514)",
    refused(
      await tx(insSeat(seatTile, ", 1, 2, 45, 'desk.single'")),
      "23514",
      "seats_tile_rotation_check",
    ),
  );
  check(
    "8 seat negative tile refused (23514)",
    refused(
      await tx(insSeat(seatTile, ", -1, 2, 0, 'desk.single'")),
      "23514",
      "seats_tile_xy_check",
    ),
  );
  check(
    "8 seat blank sprite key refused (23514)",
    refused(await tx(insSeat(seatTile, ", 1, 2, 0, '  '")), "23514", "seats_sprite_key_check"),
  );
  check(
    "8 fixture bad rotation refused (23514)",
    refused(
      await tx(insFixture("null", seatTile, ", 1, 2, 360, 'door'")),
      "23514",
      "layout_fixtures_tile_rotation_check",
    ),
  );
  check(
    "8 fixture negative tile refused (23514)",
    refused(
      await tx(insFixture("null", seatTile, ", 1, -2, 0, 'door'")),
      "23514",
      "layout_fixtures_tile_xy_check",
    ),
  );
  check(
    "8 fixture blank sprite key refused (23514)",
    refused(
      await tx(insFixture("null", seatTile, ", 1, 2, 0, '  '")),
      "23514",
      "layout_fixtures_sprite_key_check",
    ),
  );
  check(
    "8 partial grid refused (23514)",
    refused(
      await tx(
        q(`insert into rooms (org_id, code, name, grid_w) values ($1, 'C8-G1', 'g', 5)`, [A.org]),
      ),
      "23514",
      "rooms_grid_pair_check",
    ),
  );
  check(
    "8 non-positive grid refused (23514)",
    refused(
      await tx(
        q(
          `insert into rooms (org_id, code, name, grid_w, grid_h) values ($1, 'C8-G2', 'g', 0, 5)`,
          [A.org],
        ),
      ),
      "23514",
      "rooms_grid_size_check",
    ),
  );
  check(
    "8 non-array floor_zones refused (23514)",
    refused(
      await tx(
        q(
          `insert into rooms (org_id, code, name, floor_zones) values ($1, 'C8-F', 'f', '{}'::jsonb)`,
          [A.org],
        ),
      ),
      "23514",
      "rooms_floor_zones_check",
    ),
  );
  check(
    "8 negative layout_version refused (23514)",
    refused(
      await tx(
        q(`insert into rooms (org_id, code, name, layout_version) values ($1, 'C8-V', 'v', -1)`, [
          A.org,
        ]),
      ),
      "23514",
      "rooms_layout_version_check",
    ),
  );
  check(
    "8 fixture with neither kind nor sprite refused (23514)",
    refused(await tx(insFixture("null", "", "")), "23514", "layout_fixtures_kind_or_sprite_check"),
  );
  check(
    "8 placed fixture with null kind accepted",
    (await tx(insFixture("null", seatTile, ", 1, 2, 0, 'door'"), false)) === null,
  );
  check(
    "8 unknown legacy kind still refused (23514)",
    refused(await tx(insFixture("'sofa'", "", "")), "23514", "layout_fixtures_kind_check"),
  );

  // 9 device types (SIM-036.2)
  const typeNames = async (/** @type {string} */ org) =>
    (await rows("select name from device_types where org_id = $1 order by name", [org]))
      .map((r) => r.name)
      .join(",");
  const FIVE = "IP phone,Laptop,Monitor,Other,PC";
  const marker = async (/** @type {string} */ org) =>
    (await rows("select 1 from device_type_catalogs where org_id = $1", [org])).length;
  check(
    "9 orgs existing before the migration get 5 types",
    (await typeNames(oldMemberOrg)) === FIVE &&
      (await typeNames(oldRoomOrg)) === FIVE &&
      (await marker(oldMemberOrg)) === 1 &&
      (await marker(oldRoomOrg)) === 1,
  );
  const newOrg = randomUUID();
  const addMemberTo = (/** @type {string} */ org) =>
    q(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'n@simap.example', 'N')`,
      [org, randomUUID()],
    );
  await addMemberTo(newOrg)();
  check(
    "9 org created after the migration gets 5 types on first member",
    (await typeNames(newOrg)) === FIVE,
  );
  await addMemberTo(newOrg)();
  check("9 second member adds none", (await typeNames(newOrg)) === FIVE);
  await c.query(`delete from device_types where org_id = $1 and name = 'Monitor'`, [newOrg]);
  await addMemberTo(newOrg)();
  check(
    "9 deleted seed type stays deleted",
    (await typeNames(newOrg)) === "IP phone,Laptop,Other,PC",
  );
  const insType = (
    /** @type {string} */ name,
    /** @type {string} */ slot = "other",
    org = newOrg,
  ) => q(`insert into device_types (org_id, name, slot) values ($1, $2, $3)`, [org, name, slot]);
  check(
    "9 duplicate name case/space-insensitive refused (23505 device_types_org_name_key)",
    refused(await tx(insType("  ip   PHONE ")), "23505", "device_types_org_name_key"),
  );
  check(
    "9 same name in two orgs accepted",
    (await tx(async () => {
      await insType("Shared", "other", newOrg)();
      await insType("Shared", "other", oldMemberOrg)();
    }, false)) === null,
  );
  check(
    "9 bad slot refused (23514 device_types_slot_check)",
    refused(await tx(insType("Printer", "printer")), "23514", "device_types_slot_check"),
  );
  check(
    "9 blank and 61-char name refused (device_types_name_check)",
    refused(await tx(insType("   ")), "23514", "device_types_name_check") &&
      refused(await tx(insType("x".repeat(61))), "23514", "device_types_name_check"),
  );
  check(
    "9 bad Drive id refused (23514 device_types_image_check)",
    refused(
      await tx(
        q(
          `insert into device_types (org_id, name, slot, image_drive_file_id) values ($1, 'Img', 'other', 'short')`,
          [newOrg],
        ),
      ),
      "23514",
      "device_types_image_check",
    ),
  );
  check(
    "9 negative image_version refused (23514 device_types_image_version_check)",
    refused(
      await tx(
        q(
          `insert into device_types (org_id, name, slot, image_version) values ($1, 'Ver', 'other', -1)`,
          [newOrg],
        ),
      ),
      "23514",
      "device_types_image_version_check",
    ),
  );

  check(
    "9 bad sprite_key refused (23514 device_types_sprite_key_check)",
    refused(
      await tx(
        q(
          `insert into device_types (org_id, name, slot, sprite_key) values ($1, 'Spr', 'other', ' x')`,
          [newOrg],
        ),
      ),
      "23514",
      "device_types_sprite_key_check",
    ),
  );
  check(
    "9 sprite_key family or null accepted",
    (await tx(
      q(
        `insert into device_types (org_id, name, slot, sprite_key) values ($1, 'Spr1', 'other', 'device.laptop'), ($1, 'Spr2', 'other', null)`,
        [newOrg],
      ),
    )) === null,
  );

  // 10 device lifecycle (SIM-037.1)
  const od = (await rows("select * from devices where id = $1", [oldDevice]))[0];
  check(
    "10 existing device keeps its owner after the lifecycle migration",
    od.owner_id === oldMember &&
      od.serial === null &&
      od.manufacturer === null &&
      od.brand === null &&
      od.holding_note === null &&
      od.holding_expires_on === null,
  );
  check(
    "10 owner_id is nullable",
    (
      await rows(
        `select 1 from pg_attribute where attrelid = 'devices'::regclass and attname = 'owner_id' and not attnotnull`,
      )
    ).length === 1,
  );
  // an unowned device; `col` (optional) is one extra column set to `val`
  const unowned = (inv, col = "seat_id", val = null, role = "secondary") =>
    q(
      `insert into devices (org_id, name, type, inventory_number, owner_id, role, ${col})
       values ($1, 'u', 't', $2, null, $3, $4)`,
      [A.org, inv, role, val],
    );
  check("10 unowned device without a seat accepted", (await tx(unowned("U-1"), false)) === null);
  check(
    "10 unowned device at a seat refused (23514 devices_unowned_not_placed_check)",
    refused(
      await tx(unowned("U-2", "seat_id", freeSeatA)),
      "23514",
      "devices_unowned_not_placed_check",
    ),
  );
  check(
    "10 nulling the owner of a placed device refused (23514 devices_unowned_not_placed_check)",
    refused(
      await tx(
        q(`update devices set owner_id = null where org_id = $1 and id = $2`, [
          A.org,
          a.uid("8", 2),
        ]),
      ),
      "23514",
      "devices_unowned_not_placed_check",
    ),
  );
  check(
    "10 unowned device with a holding note refused (23514 devices_unowned_no_holding_check)",
    refused(
      await tx(unowned("U-3", "holding_note", "lent")),
      "23514",
      "devices_unowned_no_holding_check",
    ),
  );
  check(
    "10 unowned device with an expiry refused (23514 devices_unowned_no_holding_check)",
    refused(
      await tx(unowned("U-4", "holding_expires_on", "2027-01-01")),
      "23514",
      "devices_unowned_no_holding_check",
    ),
  );
  const ownedWith = (inv, col, v, org = A.org, owner = m1.id) =>
    q(
      `insert into devices (org_id, name, type, inventory_number, owner_id, ${col})
       values ($1, 'o', 't', $2, $3, $4)`,
      [org, inv, owner, v],
    );
  check(
    "10 serial unique per org (23505 devices_org_serial_key)",
    refused(
      await tx(async () => {
        await ownedWith("S-1", "serial", "SN-1")();
        await ownedWith("S-2", "serial", "SN-1")();
      }),
      "23505",
      "devices_org_serial_key",
    ),
  );
  const bOwner = seedRows(B).members[0].id;
  check(
    "10 same serial in another org accepted",
    (await tx(async () => {
      await ownedWith("S-3", "serial", "SN-2")();
      await ownedWith("S-3", "serial", "SN-2", B.org, bOwner)();
    }, false)) === null,
  );
  for (const col of ["serial", "manufacturer", "brand"]) {
    check(
      `10 blank, untrimmed and 101-char ${col} refused (23514 devices_${col}_check)`,
      refused(await tx(ownedWith("C-1", col, "")), "23514", `devices_${col}_check`) &&
        refused(await tx(ownedWith("C-2", col, " x")), "23514", `devices_${col}_check`) &&
        refused(await tx(ownedWith("C-3", col, "x".repeat(101))), "23514", `devices_${col}_check`),
    );
  }
  check(
    "10 blank holding note refused (23514 devices_holding_note_check)",
    refused(await tx(ownedWith("C-4", "holding_note", " ")), "23514", "devices_holding_note_check"),
  );

  const insHandoff = (device, kind, to, status = "pending", newExpires = null, from = m1.id) =>
    q(
      `insert into device_handoffs (org_id, device_id, kind, from_member_id, to_member_id, requested_by_id, status,
         new_expires_on, decided_at, decided_by_id)
       values ($1, $2, $3, $4, $5, $4, $6, $7, case when $6 = 'pending' then null else now() end,
         case when $6 = 'pending' then null else $4::uuid end)`,
      [A.org, device, kind, from, to, status, newExpires],
    );
  const hDev = a.uid("8", 3); // owned by m2, not placed
  check(
    "10 second pending handoff refused (23505 device_handoffs_one_pending_idx)",
    refused(
      await tx(async () => {
        await insHandoff(hDev, "return", null)();
        await insHandoff(hDev, "transfer", m3.id)();
      }),
      "23505",
      "device_handoffs_one_pending_idx",
    ),
  );
  check(
    "10 new pending handoff accepted after the old one is cancelled",
    (await tx(async () => {
      await insHandoff(hDev, "return", null, "cancelled")();
      await insHandoff(hDev, "return", null)();
    }, false)) === null,
  );
  check(
    "10 cross-org handoff member refused (23503)",
    refused(
      await tx(insHandoff(hDev, "return", null, "pending", null, oldMember)),
      "23503",
      undefined,
    ),
  );
  check(
    "10 bad kind refused (23514 device_handoffs_kind_check)",
    refused(await tx(insHandoff(hDev, "swap", null)), "23514", "device_handoffs_kind_check"),
  );
  check(
    "10 bad status refused (23514 device_handoffs_status_check)",
    refused(
      await tx(insHandoff(hDev, "return", null, "rejected")),
      "23514",
      "device_handoffs_status_check",
    ),
  );
  check(
    "10 transfer without a recipient refused (23514 device_handoffs_shape_check)",
    refused(await tx(insHandoff(hDev, "transfer", null)), "23514", "device_handoffs_shape_check"),
  );
  check(
    "10 extension without a new expiry refused (23514 device_handoffs_shape_check)",
    refused(await tx(insHandoff(hDev, "extension", null)), "23514", "device_handoffs_shape_check"),
  );
  check(
    "10 decided status without decided_at refused (23514 device_handoffs_decided_check)",
    refused(
      await tx(
        q(
          `insert into device_handoffs (org_id, device_id, kind, from_member_id, requested_by_id, status, decided_by_id)
           values ($1, $2, 'return', $3, $3, 'confirmed', $3)`,
          [A.org, hDev, m1.id],
        ),
      ),
      "23514",
      "device_handoffs_decided_check",
    ),
  );
  check(
    "10 pending handoff with decided_by_id refused (23514 device_handoffs_decided_by_check)",
    refused(
      await tx(
        q(
          `insert into device_handoffs (org_id, device_id, kind, from_member_id, requested_by_id, decided_by_id)
           values ($1, $2, 'return', $3, $3, $3)`,
          [A.org, hDev, m1.id],
        ),
      ),
      "23514",
      "device_handoffs_decided_by_check",
    ),
  );
  check(
    "10 decided handoff without decided_by_id refused (23514 device_handoffs_decided_by_check)",
    refused(
      await tx(
        q(
          `insert into device_handoffs (org_id, device_id, kind, from_member_id, requested_by_id, status, decided_at)
           values ($1, $2, 'return', $3, $3, 'declined', now())`,
          [A.org, hDev, m1.id],
        ),
      ),
      "23514",
      "device_handoffs_decided_by_check",
    ),
  );
  check(
    "10 device delete cascades its non-pending handoffs",
    (await tx(async () => {
      await insHandoff(hDev, "return", null, "declined")();
      await c.query(`delete from devices where org_id = $1 and id = $2`, [A.org, hDev]);
      const left = await rows(`select 1 from device_handoffs where device_id = $1`, [hDev]);
      if (left.length !== 0) throw new Error("handoff left");
    }, false)) === null,
  );

  // 11 map items (SIM-039.1)
  const itemCount = async (/** @type {string} */ org) =>
    (await rows("select count(*)::int as n from map_items where org_id = $1", [org]))[0].n;
  const catalogMarker = async (/** @type {string} */ org) =>
    (await rows("select 1 from map_item_catalogs where org_id = $1", [org])).length;
  check(
    "11 orgs seeded before SIM-042 get 106 map items",
    (await itemCount(oldMemberOrg)) === 106 &&
      (await itemCount(oldRoomOrg)) === 106 &&
      (await itemCount(stage2Org)) === 105 &&
      (await catalogMarker(oldMemberOrg)) === 1 &&
      (await catalogMarker(oldRoomOrg)) === 1,
  );
  const itemOrg = randomUUID();
  await addMemberTo(itemOrg)();
  check(
    "11 org created after the migration gets 106 map items on first member",
    (await itemCount(itemOrg)) === 106 && (await catalogMarker(itemOrg)) === 1,
  );
  await addMemberTo(itemOrg)();
  check("11 second member adds none", (await itemCount(itemOrg)) === 106);
  const sizes = (
    await rows(
      `select builtin_key, w, h from map_items where org_id = $1
       and builtin_key in ('door', 'table.meeting', 'desk.single', 'prop.mug', 'screen.projector', 'clock.wall')`,
      [itemOrg],
    )
  )
    .map((r) => `${r.builtin_key} ${r.w}x${r.h}`)
    .sort()
    .join(",");
  check(
    "11 spot sizes door 1x2, table.meeting 3x2, desk.single 2x1, prop.mug 1x1, screen.projector 2x1, clock.wall 1x1",
    sizes ===
      "clock.wall 1x1,desk.single 2x1,door 1x2,prop.mug 1x1,screen.projector 2x1,table.meeting 3x2",
  );
  await c.query(`delete from map_items where org_id = $1 and builtin_key = 'sofa'`, [itemOrg]);
  await addMemberTo(itemOrg)();
  check("11 deleted map item stays deleted", (await itemCount(itemOrg)) === 105);

  check(
    "11 SIM-297: an org seeded before the migration has scene.tet named 'Tết corner' (3x2)",
    JSON.stringify(
      await rows(
        "select name, group_name, w, h from map_items where org_id = $1 and builtin_key = 'scene.tet'",
        [oldRoomOrg],
      ),
    ) === JSON.stringify([{ name: "Tết corner", group_name: "decor", w: 3, h: 2 }]),
  );

  check(
    "11 SIM-300: an org seeded before the migration has scene.tet.bench named 'Tết bamboo bench' (3x2)",
    JSON.stringify(
      await rows(
        "select name, group_name, w, h from map_items where org_id = $1 and builtin_key = 'scene.tet.bench'",
        [oldRoomOrg],
      ),
    ) === JSON.stringify([{ name: "Tết bamboo bench", group_name: "decor", w: 3, h: 2 }]),
  );

  // SIM-042 backfill: collision fallback, existing rows untouched, a row deleted before it is not restored
  const stage2Names = await rows(
    `select builtin_key, name from map_items where org_id = $1
     and builtin_key in ('clock.wall', 'cooler.water', 'screen.projector')`,
    [stage2Org],
  );
  check(
    "11 SIM-042 backfill: a renamed 'Clock Wall' row makes the new row 'clock wall (built-in)'",
    stage2Names.length === 3 &&
      stage2Names.find((r) => r.builtin_key === "clock.wall")?.name === "clock wall (built-in)" &&
      stage2Names.find((r) => r.builtin_key === "cooler.water")?.name === "cooler water",
  );
  const sim135Keys =
    "'floor.mint','floor.sky','floor.sand','floor.peach','floor.grey','floor.xmas.plaid','floor.xmas.snow','floor.xmas.candycane','floor.xmas.pine','floor.newyear.night','floor.newyear.confetti','floor.newyear.gold2027','floor.xmas.holly','floor.xmas.holly.sparse','floor.winter.frost','floor.newyear.frost2027','floor.xmas.gingerbread','floor.xmas.gingerbread.house'";
  const sim178Keys = "'counter.coffee','picture.wall','plant.cactus','plant.tall','rug'";
  const sim250Keys =
    "'decor.xmas.santa','decor.xmas.snowman','decor.xmas.snowqueen','decor.xmas.tree'";
  const sim255Keys =
    "'decor.tet.dao','decor.tet.goat','decor.tet.mai','decor.tet.mam','decor.tet.phao','decor.tet.quat'";
  const sim2551Keys =
    "'decor.tet.banhchung','decor.tet.caudoi','decor.tet.lantern','floor.tet.blossom','floor.tet.red'";
  const newKeys = `'bin.trash','chart.flip','clock.wall','cooler.water','lamp.desk','screen.projector','chair.public','jukebox','kiosk.lottery','arena.pet','table.xidach','table.xidach.large','machine.tug','scene.tet','scene.tet.bench',${sim178Keys},${sim250Keys},${sim255Keys},${sim2551Keys},${sim135Keys}`;
  check(
    "11 SIM-042 backfill leaves existing rows unchanged",
    JSON.stringify(
      (
        await rows(
          `select * from map_items where org_id = $1 and builtin_key not in (${newKeys}) order by builtin_key`,
          [stage2Org],
        )
      ).map(
        // the SIM-140.3 columns did not exist at stage 2
        ({ origin: _o, kind: _k, blocks: _b, directional: _d, created_by: _c, ...r }) => r,
      ),
    ) === JSON.stringify(JSON.parse(stage2Snapshot)),
  );
  check(
    "11 SIM-135 rows are present on pre-existing orgs (group floor, 1x1, not hidden)",
    (
      await rows(
        `select 1 from map_items where org_id = $1 and builtin_key in (${sim135Keys})
         and group_name = 'floor' and w = 1 and h = 1 and not hidden`,
        [stage2Org],
      )
    ).length === 18,
  );
  check(
    "11 GAME-026 chair.public on pre-existing orgs (group seating, 1x1, not hidden)",
    (
      await rows(
        `select 1 from map_items where org_id = $1 and builtin_key = 'chair.public'
         and name = 'chair public' and group_name = 'seating' and w = 1 and h = 1 and not hidden`,
        [stage2Org],
      )
    ).length === 1,
  );
  check(
    "11 SIM-153 jukebox on pre-existing orgs (name jukebox, group music, 1x1, not hidden, custom columns null)",
    (
      await rows(
        `select 1 from map_items where org_id = $1 and builtin_key = 'jukebox'
         and name = 'jukebox' and group_name = 'music' and w = 1 and h = 1 and not hidden
         and origin = 'library' and kind is null and blocks is null and directional is null and created_by is null`,
        [stage2Org],
      )
    ).length === 1,
  );
  check(
    "11 SIM-178 decor keys on pre-existing orgs (name, group, w, h, not hidden, custom columns null)",
    (
      await rows(
        `select 1 from map_items where org_id = $1 and origin = 'library' and not hidden
         and kind is null and blocks is null and directional is null and created_by is null
         and (builtin_key, name, group_name, w, h) in (
           ('counter.coffee', 'counter coffee', 'counter', 1, 1),
           ('picture.wall', 'picture wall', 'picture', 1, 1),
           ('plant.cactus', 'plant cactus', 'plant', 1, 1),
           ('plant.tall', 'plant tall', 'plant', 1, 1),
           ('rug', 'rug', 'rug', 2, 1))`,
        [stage2Org],
      )
    ).length === 5,
  );
  check(
    "11 SIM-250 xmas decor keys on pre-existing orgs (name, group decor, w, h, not hidden, custom columns null)",
    (
      await rows(
        `select 1 from map_items where org_id = $1 and origin = 'library' and not hidden
         and kind is null and blocks is null and directional is null and created_by is null
         and (builtin_key, name, group_name, w, h) in (
           ('decor.xmas.santa', 'decor xmas santa', 'decor', 1, 1),
           ('decor.xmas.snowman', 'decor xmas snowman', 'decor', 1, 1),
           ('decor.xmas.snowqueen', 'decor xmas snowqueen', 'decor', 1, 1),
           ('decor.xmas.tree', 'decor xmas tree', 'decor', 2, 2))`,
        [stage2Org],
      )
    ).length === 4,
  );
  check(
    "11 SIM-255 tet decor keys on pre-existing orgs (name, group decor, w, h, not hidden, custom columns null)",
    (
      await rows(
        `select 1 from map_items where org_id = $1 and origin = 'library' and not hidden
         and kind is null and blocks is null and directional is null and created_by is null
         and (builtin_key, name, group_name, w, h) in (
           ('decor.tet.dao', 'decor tet dao', 'decor', 2, 2),
           ('decor.tet.goat', 'decor tet goat', 'decor', 1, 1),
           ('decor.tet.mai', 'decor tet mai', 'decor', 2, 2),
           ('decor.tet.mam', 'decor tet mam', 'decor', 1, 1),
           ('decor.tet.phao', 'decor tet phao', 'decor', 1, 1),
           ('decor.tet.quat', 'decor tet quat', 'decor', 1, 1))`,
        [stage2Org],
      )
    ).length === 6,
  );
  check(
    "11 SIM-255.1 tet items on pre-existing orgs (name, group, 1x1, not hidden, custom columns null)",
    (
      await rows(
        `select 1 from map_items where org_id = $1 and origin = 'library' and not hidden
         and kind is null and blocks is null and directional is null and created_by is null
         and (builtin_key, name, group_name, w, h) in (
           ('decor.tet.banhchung', 'decor tet banhchung', 'decor', 1, 1),
           ('decor.tet.caudoi', 'decor tet caudoi', 'decor', 1, 1),
           ('decor.tet.lantern', 'decor tet lantern', 'decor', 1, 1),
           ('floor.tet.blossom', 'floor tet blossom', 'floor', 1, 1),
           ('floor.tet.red', 'floor tet red', 'floor', 1, 1))`,
        [stage2Org],
      )
    ).length === 5,
  );
  check(
    "11 SIM-042 backfill does not restore a row deleted before it",
    (await rows("select 1 from map_items where org_id = $1 and builtin_key = 'sofa'", [stage2Org]))
      .length === 0,
  );

  const placement = async (/** @type {string} */ table, /** @type {string} */ id) =>
    (await rows(`select * from ${table} where id = $1`, [id]))[0];
  const keptSeat = await placement("seats", oldSeatOk);
  const keptFixture = await placement("layout_fixtures", oldFixtureOk);
  const legacy = await placement("layout_fixtures", oldFixtureLegacy);
  check(
    "11 backfill keeps valid placed fixtures and seats",
    keptSeat?.sprite_key === "desk.single" &&
      keptSeat.tile_x === 0 &&
      keptSeat.tile_rotation === 90 &&
      keptFixture?.sprite_key === "plant.large" &&
      keptFixture.tile_x === 3 &&
      legacy?.kind === "door" &&
      legacy.sprite_key === null,
  );
  const goneSeat = await placement("seats", oldSeatGone);
  check(
    "11 backfill drops undrawable fixtures and unplaces undrawable seats",
    (await placement("layout_fixtures", oldFixtureGone)) === undefined &&
      goneSeat?.tile_x === null &&
      goneSeat.tile_y === null &&
      goneSeat.tile_rotation === null &&
      goneSeat.sprite_key === null,
  );
  check(
    "11 fixture with a key not in the org catalog refused (23503 layout_fixtures_map_item_fkey)",
    refused(
      await tx(insFixture("null", seatTile, ", 1, 2, 0, 'gone.item'")),
      "23503",
      "layout_fixtures_map_item_fkey",
    ),
  );
  check(
    "11 seat with a key not in the org catalog refused (23503 seats_map_item_fkey)",
    refused(await tx(insSeat(seatTile, ", 1, 2, 0, 'gone.item'")), "23503", "seats_map_item_fkey"),
  );
  check(
    "11 map item referenced by a placement cannot be deleted (23503)",
    refused(
      await tx(async () => {
        await insFixture("null", seatTile, ", 1, 2, 0, 'door'")();
        await c.query(`delete from map_items where org_id = $1 and builtin_key = 'door'`, [A.org]);
      }),
      "23503",
      "layout_fixtures_map_item_fkey",
    ) &&
      refused(
        await tx(async () => {
          await insSeat(seatTile, ", 1, 2, 0, 'desk.single'")();
          await c.query(`delete from map_items where org_id = $1 and builtin_key = 'desk.single'`, [
            A.org,
          ]);
        }),
        "23503",
        "seats_map_item_fkey",
      ),
  );
  check(
    "11 cross-org key refused",
    refused(
      await tx(async () => {
        const bare = randomUUID(); // an org with a room but no catalog
        const room = (
          await c.query(
            `insert into rooms (org_id, code, name) values ($1, 'X-1', 'x') returning id`,
            [bare],
          )
        ).rows[0].id;
        await c.query(
          `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
           values ($1, $2, null, 1, 1, 0, 'door')`,
          [bare, room],
        );
      }),
      "23503",
      "layout_fixtures_map_item_fkey",
    ),
  );
  const insItem = (
    /** @type {string} */ key,
    /** @type {string} */ name,
    /** @type {string} */ group,
    /** @type {number} */ w,
    /** @type {number} */ h,
    extra = "",
  ) =>
    q(
      `insert into map_items (org_id, builtin_key, name, group_name, w, h${extra ? ", " + extra.split("=")[0] : ""})
       values ($1, $2, $3, $4, $5, $6${extra ? ", " + extra.split("=")[1] : ""})`,
      [A.org, key, name, group, w, h],
    );
  check(
    "11 size 0 and 5 refused (23514 map_items_size_check)",
    refused(await tx(insItem("x.size", "Size 0", "prop", 0, 1)), "23514", "map_items_size_check") &&
      refused(await tx(insItem("x.size", "Size 5", "prop", 1, 5)), "23514", "map_items_size_check"),
  );
  check(
    "11 SIM-302: only table.xidach.large may be 7x5, at no other size (23514 map_items_size_check)",
    refused(
      await tx(insItem("x.size", "Size 7x5", "prop", 7, 5)),
      "23514",
      "map_items_size_check",
    ) &&
      refused(
        await tx(insItem("x.size", "Size 5x4", "prop", 5, 4)),
        "23514",
        "map_items_size_check",
      ) &&
      refused(
        await tx(
          q(
            "update map_items set w = 3, h = 3 where org_id = $1 and builtin_key = 'table.xidach.large'",
            [itemOrg],
          ),
        ),
        "23514",
        "map_items_size_check",
      ),
  );
  check(
    "11 SIM-302: an org seeded before the migration has table.xidach.large (games, 7x5, shown)",
    JSON.stringify(
      await rows(
        "select name, group_name, w, h, hidden from map_items where org_id = $1 and builtin_key = 'table.xidach.large'",
        [oldRoomOrg],
      ),
    ) ===
      JSON.stringify([
        { name: "table xidach large", group_name: "games", w: 7, h: 5, hidden: false },
      ]),
  );
  check(
    "11 blank and 61-char name refused (23514 map_items_name_check)",
    refused(await tx(insItem("x.name", "  ", "prop", 1, 1)), "23514", "map_items_name_check") &&
      refused(
        await tx(insItem("x.name", "n".repeat(61), "prop", 1, 1)),
        "23514",
        "map_items_name_check",
      ),
  );
  check(
    "11 blank and 41-char group refused (23514 map_items_group_name_check)",
    refused(await tx(insItem("x.group", "G", " ", 1, 1)), "23514", "map_items_group_name_check") &&
      refused(
        await tx(insItem("x.group", "G", "g".repeat(41), 1, 1)),
        "23514",
        "map_items_group_name_check",
      ),
  );
  check(
    "11 duplicate name refused case- and space-insensitively (23505 map_items_org_name_key)",
    refused(await tx(insItem("x.dup", "  DOOR ", "prop", 1, 1)), "23505", "map_items_org_name_key"),
  );
  check(
    "11 duplicate key refused (23505 map_items_pkey)",
    refused(await tx(insItem("door", "Another", "prop", 1, 1)), "23505", "map_items_pkey"),
  );
  check(
    "11 bad key refused (23514 map_items_builtin_key_check)",
    refused(
      await tx(insItem("Door x", "Bad key", "prop", 1, 1)),
      "23514",
      "map_items_builtin_key_check",
    ),
  );
  check(
    "11 bad Drive id refused (23514 map_items_art_image_check)",
    refused(
      await tx(insItem("x.img", "Img", "prop", 1, 1, "art_w_drive_file_id='short'")),
      "23514",
      "map_items_art_image_check",
    ),
  );
  check(
    "11 negative image version refused (23514 map_items_art_image_version_check)",
    refused(
      await tx(insItem("x.ver", "Ver", "prop", 1, 1, "art_e_image_version=-1")),
      "23514",
      "map_items_art_image_version_check",
    ),
  );
  check(
    "11 bad sprite refused (23514 map_items_art_sprite_check)",
    refused(
      await tx(insItem("x.spr", "Spr", "prop", 1, 1, "art_n_sprite=' x'")),
      "23514",
      "map_items_art_sprite_check",
    ),
  );

  // 12 member photo (SIM-046)
  const setPhoto = (/** @type {string} */ id, /** @type {number} */ version) =>
    q(`update members set photo_drive_file_id = $2, photo_version = $3 where id = $1`, [
      m1.id,
      id,
      version,
    ]);
  const oldPhoto = (
    await rows("select photo_drive_file_id as f, photo_version as v from members where id = $1", [
      oldMember,
    ])
  )[0];
  check(
    "12 member created before the migration has no photo, version 0",
    oldPhoto.f === null && oldPhoto.v === 0,
  );
  check(
    "12 bad Drive id refused (23514 members_photo_check)",
    refused(await tx(setPhoto("bad id", 1)), "23514", "members_photo_check"),
  );
  check(
    "12 negative version refused (23514 members_photo_version_check)",
    refused(await tx(setPhoto("file_abcdefghij", -1)), "23514", "members_photo_version_check"),
  );
  check(
    "12 valid id with version 1 accepted",
    (await tx(setPhoto("file_abcdefghij", 1), false)) === null,
  );
  // 13. pixel look (SIM-047)
  const setLook = (/** @type {string} */ json) =>
    q(`update members set pixel_look = $1::jsonb where id = $2`, [json, m1.id]);
  check(
    "13 member without a look reads pixel_look null",
    (await c.query(`select pixel_look from members where id = $1`, [m1.id])).rows[0].pixel_look ===
      null,
  );
  check(
    "13 valid looks (boundaries) accepted, null again accepted",
    (await tx(async () => {
      await setLook('{"skin":0,"hair":0,"style":1,"shirt":0}')();
      await setLook('{"skin":3,"hair":5,"style":3,"shirt":6}')();
      await q(`update members set pixel_look = null where id = $1`, [m1.id])();
    }, false)) === null,
  );
  const badLooks = [
    "{}",
    '{"skin":0,"hair":0,"style":1}',
    '{"skin":0,"hair":0,"style":1,"shirt":0,"x":1}',
    '{"skin":4,"hair":0,"style":1,"shirt":0}',
    '{"skin":0,"hair":6,"style":1,"shirt":0}',
    '{"skin":0,"hair":0,"style":1,"shirt":7}',
    '{"skin":0,"hair":0,"style":0,"shirt":0}',
    '{"skin":0,"hair":0,"style":4,"shirt":0}',
    '{"skin":-1,"hair":0,"style":1,"shirt":0}',
    '{"skin":"2","hair":0,"style":1,"shirt":0}',
    '{"skin":1.5,"hair":0,"style":1,"shirt":0}',
    '{"skin":1.0,"hair":0,"style":1,"shirt":0}',
    "[]",
    "3",
    '"x"',
  ];
  for (const bad of badLooks) {
    check(
      `13 bad look refused (23514 members_pixel_look_check): ${bad}`,
      refused(await tx(setLook(bad)), "23514", "members_pixel_look_check"),
    );
  }

  // 14 presence (SIM-058)
  const b14 = seedRows(B);
  const pIns = (
    /** @type {string} */ org,
    /** @type {string} */ member,
    /** @type {string} */ seat,
    /** @type {{ source?: string, outAt?: string | null, outBy?: string | null, inAt?: string }} */ o = {},
  ) =>
    q(
      `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source, checked_out_at, checked_out_by)
       values ($1, $2, $3, (select s.room_id from seats s where s.org_id = $1 and s.id = $3), '2026-11-26', $4::timestamptz, $5, $6::timestamptz, $7)`,
      [
        org,
        member,
        seat,
        o.inAt ?? "2026-11-26T03:00:00Z",
        o.source ?? "self",
        o.outAt ?? null,
        o.outBy ?? null,
      ],
    );
  check(
    "14 valid presence rows accepted (self open, provider closed by day_end)",
    (await tx(async () => {
      await pIns(A.org, m1.id, seatA)();
      await c.query(`delete from presence where org_id = $1`, [A.org]);
      await pIns(A.org, m1.id, seatA, {
        source: "provider",
        outAt: "2026-11-26T09:00:00Z",
        outBy: "day_end",
      })();
    }, false)) === null,
  );
  check(
    "14 duplicate (org, member, work date) refused (23505 presence_org_member_date_key)",
    refused(
      await tx(async () => {
        await pIns(A.org, m1.id, seatA)();
        await pIns(A.org, m1.id, freeSeatA)();
      }),
      "23505",
      "presence_org_member_date_key",
    ),
  );
  check(
    "14 bad source refused (23514 presence_source_check)",
    refused(await tx(pIns(A.org, m1.id, seatA, { source: "x" })), "23514", "presence_source_check"),
  );
  check(
    "14 bad checked_out_by refused (23514 presence_checked_out_by_check)",
    refused(
      await tx(pIns(A.org, m1.id, seatA, { outAt: "2026-11-26T09:00:00Z", outBy: "x" })),
      "23514",
      "presence_checked_out_by_check",
    ),
  );
  check(
    "14 checked_out_by without checked_out_at refused (23514 presence_checkout_pair_check)",
    refused(
      await tx(pIns(A.org, m1.id, seatA, { outBy: "self" })),
      "23514",
      "presence_checkout_pair_check",
    ),
  );
  check(
    "14 checked out before checked in refused (23514 presence_checkout_order_check)",
    refused(
      await tx(pIns(A.org, m1.id, seatA, { outAt: "2026-11-26T02:00:00Z", outBy: "self" })),
      "23514",
      "presence_checkout_order_check",
    ),
  );
  check(
    "14 cross-org member refused (23503 presence_member_fkey)",
    refused(await tx(pIns(A.org, b14.members[0].id, seatA)), "23503", "presence_member_fkey"),
  );
  check(
    "14 cross-org seat refused (23502 room_id not null)",
    refused(await tx(pIns(A.org, m1.id, b14.uid("6", 11))), "23502", undefined),
  );
  check(
    "14 cross-org seat with an own-org room refused (23503 presence_seat_room_fkey)",
    refused(
      await tx(
        q(
          `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
           values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $4), '2026-11-26', now(), 'self')`,
          [A.org, m1.id, b14.uid("6", 11), seatA],
        ),
      ),
      "23503",
      "presence_seat_room_fkey",
    ),
  );
  check(
    "14 presence insert without room_id refused (23502)",
    refused(
      await tx(
        q(
          `insert into presence (org_id, member_id, seat_id, work_date, checked_in_at, source)
           values ($1, $2, $3, '2026-11-26', now(), 'self')`,
          [A.org, m1.id, seatA],
        ),
      ),
      "23502",
      undefined,
    ),
  );
  check(
    "14 seat delete cascades presence",
    (await tx(async () => {
      await pIns(A.org, m1.id, freeSeatA)();
      await c.query(`delete from seats where org_id = $1 and id = $2`, [A.org, freeSeatA]);
      const n = (
        await c.query(`select count(*)::int as n from presence where seat_id = $1`, [freeSeatA])
      ).rows[0].n;
      if (n !== 0) throw new Error("presence survived the seat delete");
    }, false)) === null,
  );

  // 14a lobby expand (SIM-226)
  const lobbyCol = await rows(`
    select table_name, column_name, is_nullable, data_type, column_default from information_schema.columns
    where table_schema = 'public' and (table_name, column_name) in (('rooms', 'lobby'), ('presence', 'room_id'), ('presence', 'seat_id'))`);
  const lobbyColOf = (/** @type {string} */ t, /** @type {string} */ n) =>
    lobbyCol.find((r) => r.table_name === t && r.column_name === n);
  check(
    "14 rooms.lobby is boolean not null default false; existing rooms read false",
    lobbyColOf("rooms", "lobby")?.data_type === "boolean" &&
      lobbyColOf("rooms", "lobby")?.is_nullable === "NO" &&
      lobbyColOf("rooms", "lobby")?.column_default === "false" &&
      (await rows(`select 1 from rooms where lobby is distinct from false limit 1`)).length === 0,
  );
  check(
    "14 presence.room_id exists and is not null; presence.seat_id is nullable",
    lobbyColOf("presence", "room_id")?.data_type === "uuid" &&
      lobbyColOf("presence", "room_id")?.is_nullable === "NO" &&
      lobbyColOf("presence", "seat_id")?.is_nullable === "YES",
  );
  const lobbyCons = await rows(`
    select conrelid::regclass::text as tbl, conname, confdeltype from pg_constraint
    where conname in ('seats_org_id_room_key', 'presence_room_fkey', 'presence_seat_room_fkey',
                      'presence_seat_room_check', 'presence_seat_fkey')`);
  const consOf = (/** @type {string} */ n) => lobbyCons.find((r) => r.conname === n);
  check(
    "14 constraints present: seats_org_id_room_key, presence_room_fkey, presence_seat_room_fkey (on delete cascade); presence_seat_room_check and presence_seat_fkey gone",
    consOf("seats_org_id_room_key")?.tbl === "seats" &&
      consOf("presence_room_fkey")?.confdeltype === "c" &&
      consOf("presence_seat_room_fkey")?.confdeltype === "c" &&
      consOf("presence_seat_room_check") === undefined &&
      consOf("presence_seat_fkey") === undefined,
  );
  check(
    "14 trigger presence_fill_room_trg and function presence_fill_room gone",
    (
      await rows(
        `select 1 from pg_trigger where tgrelid = 'presence'::regclass and tgname = 'presence_fill_room_trg'`,
      )
    ).length === 0 &&
      (await rows(`select 1 from pg_proc where proname = 'presence_fill_room'`)).length === 0,
  );
  const lobbyIdx = await rows(`
    select indexname, indexdef from pg_indexes
    where tablename = 'presence' and indexname in ('presence_org_room_date_idx', 'presence_org_seat_date_idx')`);
  check(
    "14 index presence_org_room_date_idx on (org_id, room_id, work_date); presence_org_seat_date_idx kept",
    lobbyIdx.length === 2 &&
      lobbyIdx
        .find((r) => r.indexname === "presence_org_room_date_idx")
        ?.indexdef.includes("(org_id, room_id, work_date)") === true,
  );
  check(
    "14 no presence row with a seat has a room_id other than its seat's room",
    (
      await rows(`
        select 1 from presence p left join seats s on s.org_id = p.org_id and s.id = p.seat_id
        where p.seat_id is not null and p.room_id is distinct from s.room_id limit 1`)
    ).length === 0,
  );

  // 14b presence status (SIM-089)
  const statusCol = await rows(`
    select is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'presence' and column_name = 'status_key'`);
  check(
    "14 presence.status_key exists and is nullable",
    statusCol.length === 1 && statusCol[0].is_nullable === "YES",
  );
  check(
    "14 presence.status_key accepts old and new keys and null",
    (await tx(async () => {
      await pIns(A.org, m1.id, seatA)();
      for (const k of [
        "busy",
        "in_call",
        "chill",
        "need_help",
        "meeting",
        "lunch",
        "focus",
        null,
      ]) {
        await c.query(`update presence set status_key = $2 where org_id = $1`, [A.org, k]);
      }
    }, false)) === null,
  );
  check(
    "14 bad status_key refused (23514 presence_status_key_check)",
    refused(
      await tx(async () => {
        await pIns(A.org, m1.id, seatA)();
        await c.query(`update presence set status_key = 'x' where org_id = $1`, [A.org]);
      }),
      "23514",
      "presence_status_key_check",
    ),
  );

  // 15 member sync (SIM-020)
  const leftCol = await rows(`
    select is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'members' and column_name = 'left_org_at'`);
  check(
    "15 members.left_org_at exists and is nullable",
    leftCol.length === 1 && leftCol[0].is_nullable === "YES",
  );
  const syncOrg = SEED_ORGS[0].org;
  const syncIns = (/** @type {string | null} */ result) =>
    q(`insert into org_member_sync (org_id, last_result) values ($1, $2)`, [syncOrg, result]);
  check(
    "15 org_member_sync accepts a null and a valid last_result",
    (await tx(async () => {
      await syncIns(null)();
      await c.query(`delete from org_member_sync where org_id = $1`, [syncOrg]);
      await syncIns("rate_limited")();
    }, false)) === null,
  );
  check(
    "15 bad last_result refused (23514 org_member_sync_result_check)",
    refused(await tx(syncIns("boom")), "23514", "org_member_sync_result_check"),
  );
  check(
    "15 second row for one org refused (23505 org_member_sync_pkey)",
    refused(
      await tx(async () => {
        await syncIns("ok")();
        await syncIns("ok")();
      }),
      "23505",
      "org_member_sync_pkey",
    ),
  );

  // 16 room chat (SIM-081)
  const chatIns = (
    /** @type {string} */ org,
    /** @type {string} */ room,
    /** @type {string} */ author,
    /** @type {string} */ body,
  ) =>
    q(`insert into chat_message (org_id, room_id, author_id, body) values ($1, $2, $3, $4)`, [
      org,
      room,
      author,
      body,
    ]);
  const b16 = seedRows(B);
  check(
    "16 valid message accepted",
    (await tx(chatIns(A.org, roomA, m1.id, "Chào cả nhà"), false)) === null,
  );
  check(
    "16 empty body refused (23514 chat_message_body_check)",
    refused(await tx(chatIns(A.org, roomA, m1.id, "")), "23514", "chat_message_body_check"),
  );
  check(
    "16 501 code points refused (23514 chat_message_body_check)",
    refused(
      await tx(chatIns(A.org, roomA, m1.id, "a".repeat(501))),
      "23514",
      "chat_message_body_check",
    ),
  );
  check(
    "16 500 two-UTF-16-unit emoji accepted",
    (await tx(chatIns(A.org, roomA, m1.id, "\u{1F600}".repeat(500)), false)) === null,
  );
  check(
    "16 deleted row with a non-empty body refused (23514 chat_message_body_check)",
    refused(
      await tx(
        q(
          `insert into chat_message (org_id, room_id, author_id, body, deleted_at, deleted_by, del_seq)
           values ($1, $2, $3, 'x', now(), 's', nextval('chat_message_del_seq'))`,
          [A.org, roomA, m1.id],
        ),
      ),
      "23514",
      "chat_message_body_check",
    ),
  );
  check(
    "16 deleted_at without deleted_by/del_seq refused (23514 chat_message_deleted_check)",
    refused(
      await tx(
        q(
          `insert into chat_message (org_id, room_id, author_id, body, deleted_at) values ($1, $2, $3, '', now())`,
          [A.org, roomA, m1.id],
        ),
      ),
      "23514",
      "chat_message_deleted_check",
    ),
  );
  check(
    "16 explicit id refused (428C9, generated always)",
    refused(
      await tx(
        q(
          `insert into chat_message (id, org_id, room_id, author_id, body) values (1, $1, $2, $3, 'x')`,
          [A.org, roomA, m1.id],
        ),
      ),
      "428C9",
      undefined,
    ),
  );
  check(
    "16 cross-org room refused (23503 chat_message_room_fkey)",
    refused(
      await tx(chatIns(A.org, b16.uid("5", 1), m1.id, "x")),
      "23503",
      "chat_message_room_fkey",
    ),
  );
  check(
    "16 cross-org author refused (23503 chat_message_author_fkey)",
    refused(
      await tx(chatIns(A.org, roomA, b16.members[0].id, "x")),
      "23503",
      "chat_message_author_fkey",
    ),
  );
  const readIns = (
    /** @type {string} */ org,
    /** @type {string} */ member,
    /** @type {number} */ last = 1,
  ) =>
    q(`insert into chat_read (org_id, member_id, room_id, last_read_id) values ($1, $2, $3, $4)`, [
      org,
      member,
      roomA,
      last,
    ]);
  check(
    "16 duplicate chat_read (org, member, room) refused (23505 chat_read_org_member_room_key)",
    refused(
      await tx(async () => {
        await readIns(A.org, m1.id)();
        await readIns(A.org, m1.id)();
      }),
      "23505",
      "chat_read_org_member_room_key",
    ),
  );
  check(
    "16 last_read_id = 0 refused (23514 chat_read_last_read_check)",
    refused(await tx(readIns(A.org, m1.id, 0)), "23514", "chat_read_last_read_check"),
  );
  check(
    "16 cross-org chat_read member refused (23503 chat_read_member_fkey)",
    refused(await tx(readIns(A.org, b16.members[0].id)), "23503", "chat_read_member_fkey"),
  );
  check(
    "16 room delete cascades chat_message and chat_read",
    (await tx(async () => {
      const room = (
        await c.query(
          `insert into rooms (org_id, code, name) values ($1, 'CHAT16', 'Chat check') returning id`,
          [A.org],
        )
      ).rows[0].id;
      await c.query(
        `insert into chat_message (org_id, room_id, author_id, body) values ($1, $2, $3, 'x')`,
        [A.org, room, m1.id],
      );
      await c.query(
        `insert into chat_read (org_id, member_id, room_id, last_read_id) values ($1, $2, $3, 1)`,
        [A.org, m1.id, room],
      );
      await c.query(`delete from rooms where org_id = $1 and id = $2`, [A.org, room]);
      const n = (
        await c.query(
          `select (select count(*) from chat_message where room_id = $1)::int
                + (select count(*) from chat_read where room_id = $1)::int as n`,
          [room],
        )
      ).rows[0].n;
      if (n !== 0) throw new Error("chat rows survived the room delete");
    }, false)) === null,
  );

  // 16b chat mentions (SIM-101)
  const mentionIns = (
    /** @type {string} */ org,
    /** @type {number | string} */ message,
    /** @type {string} */ member,
    /** @type {number} */ start = 0,
    /** @type {number} */ end = 3,
  ) =>
    q(
      `insert into chat_message_mention (org_id, message_id, member_id, start_cp, end_cp) values ($1, $2, $3, $4, $5)`,
      [org, message, member, start, end],
    );
  const newMsg = async () =>
    (
      await c.query(
        `insert into chat_message (org_id, room_id, author_id, body) values ($1, $2, $3, '@an hi') returning id::text as id`,
        [A.org, roomA, m1.id],
      )
    ).rows[0].id;
  check(
    "16b cross-org mention member refused (23503 chat_message_mention_member_fkey)",
    refused(
      await tx(async () => {
        await mentionIns(A.org, await newMsg(), b16.members[0].id)();
      }),
      "23503",
      "chat_message_mention_member_fkey",
    ),
  );
  check(
    "16b bad range refused (23514 chat_message_mention_range_check)",
    refused(
      await tx(async () => {
        await mentionIns(A.org, await newMsg(), m1.id, 2, 3)();
      }),
      "23514",
      "chat_message_mention_range_check",
    ),
  );
  check(
    "16b message delete cascades mentions",
    (await tx(async () => {
      const id = await newMsg();
      await mentionIns(A.org, id, m1.id)();
      await c.query(`delete from chat_message where org_id = $1 and id = $2`, [A.org, id]);
      const n = (
        await c.query(`select count(*)::int as n from chat_message_mention where message_id = $1`, [
          id,
        ])
      ).rows[0].n;
      if (n !== 0) throw new Error("mention rows survived the message delete");
    }, false)) === null,
  );

  // 16c push subscriptions (SIM-102.1)
  const pushIns = (
    /** @type {string} */ org,
    /** @type {string} */ member,
    /** @type {string} */ endpoint,
    /** @type {string} */ p256dh = "k",
    /** @type {string} */ auth = "a",
  ) =>
    q(
      `insert into push_subscriptions (org_id, member_id, endpoint, p256dh, auth) values ($1, $2, $3, $4, $5)`,
      [org, member, endpoint, p256dh, auth],
    );
  check(
    "16c cross-org push member refused (23503 push_subscriptions_member_fkey)",
    refused(
      await tx(pushIns(A.org, b16.members[0].id, "https://fcm.googleapis.com/x/1")),
      "23503",
      "push_subscriptions_member_fkey",
    ),
  );
  check(
    "16c same endpoint twice, also across orgs, refused (23505 push_subscriptions_endpoint_key)",
    refused(
      await tx(async () => {
        await pushIns(A.org, m1.id, "https://fcm.googleapis.com/x/2")();
        await pushIns(B.org, b16.members[0].id, "https://fcm.googleapis.com/x/2")();
      }),
      "23505",
      "push_subscriptions_endpoint_key",
    ),
  );
  check(
    "16c http endpoint refused (23514 push_subscriptions_endpoint_check)",
    refused(
      await tx(pushIns(A.org, m1.id, "http://fcm.googleapis.com/x/3")),
      "23514",
      "push_subscriptions_endpoint_check",
    ),
  );
  check(
    "16c empty keys refused (23514 push_subscriptions_keys_check)",
    refused(
      await tx(pushIns(A.org, m1.id, "https://fcm.googleapis.com/x/4", "", "a")),
      "23514",
      "push_subscriptions_keys_check",
    ),
  );
  check(
    "16c push_subscriptions_member_idx on (org_id, member_id)",
    (
      await c.query(
        `select indexdef from pg_indexes where tablename = 'push_subscriptions' and indexname = 'push_subscriptions_member_idx'`,
      )
    ).rows[0]?.indexdef.includes("(org_id, member_id)") === true,
  );

  // 17 room disable (SIM-087)
  const room17 = (
    await c.query(
      `insert into rooms (org_id, code, name) values ($1, 'DIS17', 'Disable check') returning id`,
      [A.org],
    )
  ).rows[0].id;
  const seat17 = (
    await c.query(
      `insert into seats (org_id, room_id, seq, code) values ($1, $2, 1, 'DIS17-1') returning id`,
      [A.org, room17],
    )
  ).rows[0].id;
  const disable17 = q(
    `update rooms set disabled_at = now(), disabled_by = 'sub' where org_id = $1 and id = $2`,
    [A.org, room17],
  );
  check(
    "17 disabled_at without disabled_by refused (23514 rooms_disabled_pair_check)",
    refused(
      await tx(
        q(`update rooms set disabled_at = now() where org_id = $1 and id = $2`, [A.org, room17]),
      ),
      "23514",
      "rooms_disabled_pair_check",
    ),
  );
  check(
    "17 disabled_by without disabled_at refused (23514 rooms_disabled_pair_check)",
    refused(
      await tx(
        q(`update rooms set disabled_by = 'sub' where org_id = $1 and id = $2`, [A.org, room17]),
      ),
      "23514",
      "rooms_disabled_pair_check",
    ),
  );
  check("17 empty room can be disabled", (await tx(disable17, false)) === null);
  check(
    "17 occupant in a disabled room refused (23514 seats_occupant_room_enabled)",
    refused(
      await tx(async () => {
        await disable17();
        await c.query(`update seats set occupant_id = $3 where org_id = $1 and id = $2`, [
          A.org,
          seat17,
          m1.id,
        ]);
      }),
      "23514",
      "seats_occupant_room_enabled",
    ),
  );
  check(
    "17 placed device in a disabled room refused (23514 devices_seat_room_enabled)",
    refused(
      await tx(async () => {
        await disable17();
        await newDevice("T-D17", m1.id, seat17, "secondary")();
      }),
      "23514",
      "devices_seat_room_enabled",
    ),
  );
  check(
    "17 disabling an occupied room refused (23514 rooms_disabled_empty)",
    refused(
      await tx(async () => {
        await c.query(`update seats set occupant_id = $3 where org_id = $1 and id = $2`, [
          A.org,
          seat17,
          m1.id,
        ]);
        await disable17();
      }),
      "23514",
      "rooms_disabled_empty",
    ),
  );
  check(
    "17 disabling a room with a placed device refused (23514 rooms_disabled_empty)",
    refused(
      await tx(async () => {
        await newDevice("T-D17B", m1.id, seat17, "secondary")();
        await disable17();
      }),
      "23514",
      "rooms_disabled_empty",
    ),
  );
  check(
    "17 release and seat insert in a disabled room accepted",
    (await tx(async () => {
      await disable17();
      await c.query(`update seats set occupant_id = null where org_id = $1 and id = $2`, [
        A.org,
        seat17,
      ]);
      await c.query(
        `insert into seats (org_id, room_id, seq, code) values ($1, $2, 2, 'DIS17-2')`,
        [A.org, room17],
      );
    }, false)) === null,
  );

  // 18 member removal (SIM-020.1)
  const removalCol = await rows(`
    select is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'members' and column_name = 'removal_requested_at'`);
  check(
    "18 members.removal_requested_at exists and is nullable",
    removalCol.length === 1 && removalCol[0].is_nullable === "YES",
  );

  // 19 seat sets (SIM-104)
  const catalogOrgs = (await rows(`select org_id from map_item_catalogs`)).map((r) => r.org_id);
  const stdOk = async (/** @type {string} */ org) => {
    const r = await rows(
      `select name, mode, desk_key, chair_key, hidden from seat_sets where org_id = $1 and is_default`,
      [org],
    );
    return (
      r.length === 1 &&
      r[0].name === "Standard" &&
      r[0].mode === "desk_chair" &&
      r[0].desk_key === "desk.single" &&
      r[0].chair_key === "chair.office" &&
      r[0].hidden === false
    );
  };
  let allStd = catalogOrgs.length > 0;
  for (const o of catalogOrgs) allStd = allStd && (await stdOk(o));
  check(
    "19 every seeded org has exactly one default Standard set (desk_chair, desk.single, chair.office)",
    allStd && (await stdOk(oldRoomOrg)) && (await stdOk(stage2Org)),
  );
  check(
    "19 seats made before the migration reference their org's Standard set",
    (
      await rows(
        `select 1 from seats s where s.seat_set_id is distinct from
           (select d.id from seat_sets d where d.org_id = s.org_id and d.is_default)
         union all select 1 where not exists (select 1 from seats where id = any($1))`,
        [[oldSeatOk, oldSeatGone]],
      )
    ).length === 0,
  );
  check(
    "19 old fixture seats are set",
    (
      await rows(`select 1 from seats where id = any($1) and seat_set_id is not null`, [
        [oldSeatOk, oldSeatGone],
      ])
    ).length === 2,
  );
  const std19 = (
    await rows(`select id from seat_sets where org_id = $1 and is_default`, [A.org])
  )[0].id;
  check(
    "19 a second default set refused (23505 seat_sets_org_default_key)",
    refused(
      await tx(
        q(
          `insert into seat_sets (org_id, name, mode, desk_key, is_default) values ($1, 'Second', 'desk', 'desk.single', true)`,
          [A.org],
        ),
      ),
      "23505",
      "seat_sets_org_default_key",
    ),
  );
  check(
    "19 desk-only without desk / chair-only without chair refused (23514 seat_sets_keys_check)",
    refused(
      await tx(
        q(`insert into seat_sets (org_id, name, mode) values ($1, 'No desk', 'desk')`, [A.org]),
      ),
      "23514",
      "seat_sets_keys_check",
    ) &&
      refused(
        await tx(
          q(`insert into seat_sets (org_id, name, mode) values ($1, 'No chair', 'chair')`, [A.org]),
        ),
        "23514",
        "seat_sets_keys_check",
      ),
  );
  const stdB19 = (
    await rows(`select id from seat_sets where org_id = $1 and is_default`, [B.org])
  )[0].id;
  check(
    "19 cross-org seat_set_id refused (23503 seats_seat_set_fkey)",
    refused(
      await tx(
        q(`update seats set seat_set_id = $2 where org_id = $1 and id = $3`, [
          A.org,
          stdB19,
          seatA,
        ]),
      ),
      "23503",
      "seats_seat_set_fkey",
    ),
  );
  const newOrg19 = randomUUID();
  await c.query(
    `insert into members (org_id, sub, email, display_name) values ($1, $2, 'n19@simap.example', 'N19')`,
    [newOrg19, randomUUID()],
  );
  check("19 an org created after the migration gets Standard", await stdOk(newOrg19));
  check(
    "19 previous-image seat insert (no seat_set_id) succeeds and gets Standard",
    (await tx(async () => {
      const r = await c.query(
        `insert into seats (org_id, room_id, seq, code) values ($1, $2, 3, 'DIS17-3') returning seat_set_id`,
        [A.org, room17],
      );
      if (r.rows[0].seat_set_id !== std19) throw new Error("seat did not get Standard");
    }, false)) === null,
  );
  check(
    "19 previous-image member insert succeeds",
    (await rows(`select 1 from members where org_id = $1`, [newOrg19])).length === 1,
  );

  // 20 notifications (SIM-093)
  const ntfIns = (
    /** @type {string} */ kind,
    /** @type {string} */ entityType = "seat",
    /** @type {string} */ payload = "{}",
  ) =>
    q(
      `insert into notifications (org_id, member_id, kind, entity_type, entity_id, payload)
       values ($1, $2, $3, $4, gen_random_uuid(), $5::jsonb)`,
      [A.org, m1.id, kind, entityType, payload],
    );
  check(
    "20 unknown kind refused (23514 notifications_kind_check)",
    refused(await tx(ntfIns("bogus")), "23514", "notifications_kind_check"),
  );
  check(
    "20 unknown entity type refused (23514 notifications_entity_type_check)",
    refused(
      await tx(ntfIns("seat_assigned", "bogus_type")),
      "23514",
      "notifications_entity_type_check",
    ),
  );
  check(
    "20 array payload refused (23514 notifications_payload_check)",
    refused(
      await tx(ntfIns("seat_assigned", "seat", "[]")),
      "23514",
      "notifications_payload_check",
    ),
  );
  check(
    "20 payload over 1024 bytes refused (23514 notifications_payload_check)",
    refused(
      await tx(ntfIns("seat_assigned", "seat", JSON.stringify({ seat: "x".repeat(1100) }))),
      "23514",
      "notifications_payload_check",
    ),
  );
  check(
    "20 notifications_member_created_idx on (org_id, member_id, created_at desc, id desc)",
    (
      await rows(
        `select indexdef from pg_indexes where tablename = 'notifications' and indexname = 'notifications_member_created_idx'`,
      )
    )[0]?.indexdef.includes("(org_id, member_id, created_at DESC, id DESC)") === true,
  );
  check(
    "20 notifications_member_unread_idx is partial on read_at is null",
    (
      await rows(
        `select indexdef from pg_indexes where tablename = 'notifications' and indexname = 'notifications_member_unread_idx'`,
      )
    )[0]?.indexdef.includes("(org_id, member_id, created_at) WHERE (read_at IS NULL)") === true,
  );
  check(
    "20 a notification survives a member status change (no FK)",
    (await tx(async () => {
      await ntfIns("seat_released", "seat", '{"seat":"A-1","room":"A"}')();
      await c.query(`update members set status = 'deactivated' where id = $1`, [m3.id]);
      await c.query(`update members set status = 'active' where id = $1`, [m3.id]);
      const n = (
        await c.query(`select count(*)::int as n from notifications where org_id = $1`, [A.org])
      ).rows[0].n;
      if (n !== 1) throw new Error("notification missing");
    }, false)) === null,
  );

  // 21 members tier (SIM-093.6)
  check(
    "21 members.tier exists, text, nullable",
    (
      await rows(
        `select data_type, is_nullable from information_schema.columns
         where table_name = 'members' and column_name = 'tier'`,
      )
    ).some((r) => r.data_type === "text" && r.is_nullable === "YES"),
  );
  check(
    "21 members.earners_hidden is boolean not null default false (D253)",
    (
      await rows(
        `select data_type, is_nullable, column_default from information_schema.columns
         where table_name = 'members' and column_name = 'earners_hidden'`,
      )
    ).some(
      (r) => r.data_type === "boolean" && r.is_nullable === "NO" && r.column_default === "false",
    ),
  );
  check(
    "21 unknown tier refused (23514 members_tier_check)",
    refused(
      await tx(q(`update members set tier = 'owner' where id = $1`, [m1.id])),
      "23514",
      "members_tier_check",
    ),
  );
  check(
    "21 user/manager/admin/null accepted",
    (await tx(async () => {
      for (const t of ["user", "manager", "admin", null]) {
        await c.query(`update members set tier = $2 where id = $1`, [m1.id, t]);
      }
    }, false)) === null,
  );
  check(
    "21 previous-image member insert (no tier) succeeds with tier null",
    (await tx(async () => {
      const r = await c.query(
        `insert into members (org_id, sub, email, display_name)
         values ($1, $2, 'tier21@simap.example', 'Tier21') returning tier`,
        [A.org, randomUUID()],
      );
      if (r.rows[0].tier !== null) throw new Error("tier not null");
    }, false)) === null,
  );

  // 22 seat set art (SIM-111)
  const art22 = (
    /** @type {string} */ org,
    /** @type {string} */ set,
    /** @type {string} */ role,
    /** @type {string} */ dir,
    /** @type {string | null} */ file,
    /** @type {number} */ version,
  ) =>
    q(
      `insert into seat_set_art (org_id, seat_set_id, role, dir, drive_file_id, image_version)
       values ($1, $2, $3, $4, $5, $6)`,
      [org, set, role, dir, file, version],
    );
  const FILE22 = "file22_abcdefghij";
  check(
    "22 seat_set_art columns exist",
    (
      await rows(
        `select column_name from information_schema.columns where table_name = 'seat_set_art'`,
      )
    ).length === 8,
  );
  check(
    "22 valid rows accepted (an image, a removed image)",
    (await tx(async () => {
      await art22(A.org, std19, "desk", "n", FILE22, 1)();
      await art22(A.org, std19, "chair", "s", null, 2)();
    }, false)) === null,
  );
  check(
    "22 role 'seat' refused (23514 seat_set_art_role_check)",
    refused(
      await tx(art22(A.org, std19, "seat", "n", FILE22, 1)),
      "23514",
      "seat_set_art_role_check",
    ),
  );
  check(
    "22 dir 'x' refused (23514 seat_set_art_dir_check)",
    refused(
      await tx(art22(A.org, std19, "desk", "x", FILE22, 1)),
      "23514",
      "seat_set_art_dir_check",
    ),
  );
  check(
    "22 bad file id refused (23514 seat_set_art_image_check)",
    refused(
      await tx(art22(A.org, std19, "desk", "n", "bad id", 1)),
      "23514",
      "seat_set_art_image_check",
    ),
  );
  check(
    "22 image_version -1 refused (23514 seat_set_art_image_version_check)",
    refused(
      await tx(art22(A.org, std19, "desk", "n", FILE22, -1)),
      "23514",
      "seat_set_art_image_version_check",
    ),
  );
  check(
    "22 duplicate (org, set, role, dir) refused (23505 seat_set_art_pkey)",
    refused(
      await tx(async () => {
        await art22(A.org, std19, "desk", "n", FILE22, 1)();
        await art22(A.org, std19, "desk", "n", FILE22, 2)();
      }),
      "23505",
      "seat_set_art_pkey",
    ),
  );
  check(
    "22 cross-org seat_set_id refused (23503 seat_set_art_set_fkey)",
    refused(
      await tx(art22(A.org, stdB19, "desk", "n", FILE22, 1)),
      "23503",
      "seat_set_art_set_fkey",
    ),
  );
  check(
    "22 a previous-image seat_sets update (no art) still succeeds",
    (await tx(
      q(`update seat_sets set hidden = false, updated_at = now() where org_id = $1 and id = $2`, [
        A.org,
        std19,
      ]),
      false,
    )) === null,
  );

  // 23 notification device import (SIM-126.1)
  check(
    "23 device_import_assigned accepted",
    (await tx(ntfIns("device_import_assigned", "device", '{"count":2}'), false)) === null,
  );
  check(
    "23 every previous kind still accepted",
    (await tx(async () => {
      for (const k of [
        "seat_request_approved",
        "seat_request_rejected",
        "seat_assigned",
        "seat_released",
        "device_transfer_waiting",
        "device_return_confirmed",
        "device_extension_approved",
        "device_extension_rejected",
        "work_seat_request",
        "work_device_return",
        "work_device_extension",
      ]) {
        await ntfIns(k)();
      }
    }, false)) === null,
  );
  check(
    "23 unknown kind still refused (23514 notifications_kind_check)",
    refused(await tx(ntfIns("device_import_other")), "23514", "notifications_kind_check"),
  );

  // 24 notification chat mention (SIM-130)
  check(
    "24 chat_mention with entity type room accepted",
    (await tx(ntfIns("chat_mention", "room", '{"room":"R1","messageId":"42"}'), false)) === null,
  );
  check(
    "24 every previous kind and entity type still accepted",
    (await tx(async () => {
      for (const t of ["seat", "seat_request", "device", "device_handoff"]) {
        await ntfIns("seat_assigned", t)();
      }
      for (const k of ["seat_released", "work_device_extension", "device_import_assigned"]) {
        await ntfIns(k)();
      }
    }, false)) === null,
  );
  check(
    "24 unknown kind and entity type still refused (23514)",
    refused(await tx(ntfIns("chat_mention_other", "room")), "23514", "notifications_kind_check") &&
      refused(
        await tx(ntfIns("chat_mention", "bogus_type")),
        "23514",
        "notifications_entity_type_check",
      ),
  );

  // 25 character options (GAME-013)
  const seedExpect = [
    ["skin", 4],
    ["hair", 6],
    ["shirt", 7],
    ["pants", 6],
  ];
  const seedOk = async (/** @type {string} */ org) => {
    const m = await rows(`select 1 from character_option_catalogs where org_id = $1`, [org]);
    const cs = await rows(
      `select kind, builtin_key, name, hex, sort, hidden from character_colours where org_id = $1`,
      [org],
    );
    const st = await rows(
      `select style_key, name, sort, hidden from character_hair_styles where org_id = $1 order by sort`,
      [org],
    );
    const colourOk = seedExpect.every(([kind, n]) => {
      const l = cs.filter((r) => r.kind === kind).sort((x, y) => x.sort - y.sort);
      return (
        l.length === n &&
        l.every(
          (r, i) =>
            r.builtin_key === `${kind}.${i}` &&
            r.name === `${String(kind)[0].toUpperCase()}${String(kind).slice(1)} ${i + 1}` &&
            /^#[0-9a-f]{6}$/.test(r.hex) &&
            r.sort === i &&
            r.hidden === false,
        )
      );
    });
    return (
      m.length === 1 &&
      cs.length === 23 &&
      colourOk &&
      st.length === 7 &&
      st.every(
        (r, i) => r.style_key === i + 1 && r.name === `Style ${i + 1}` && r.sort === i && !r.hidden,
      )
    );
  };
  const orgs25 = (
    await rows(
      `select org_id from members union select org_id from rooms union select org_id from seats
       union select org_id from devices union select org_id from groups
       union select org_id from device_type_catalogs union select org_id from map_item_catalogs`,
    )
  ).map((r) => r.org_id);
  let all25 = orgs25.length > 0;
  for (const o of orgs25) all25 = all25 && (await seedOk(o));
  check(
    "25 every pre-existing org (union of org tables) and oldRoomOrg / stage2Org have a marker and the full seed",
    all25 && (await seedOk(oldRoomOrg)) && (await seedOk(stage2Org)),
  );
  const newOrg25 = randomUUID();
  const oldInsert25 = await tx(
    q(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'n25@simap.example', 'N25')`,
      [newOrg25, randomUUID()],
    ),
  );
  check(
    "25 previous-image member insert (old columns only) succeeds and seeds the org",
    oldInsert25 === null && (await seedOk(newOrg25)),
  );
  await c.query(
    `update character_colours set hidden = true, name = 'Kept' where org_id = $1 and builtin_key = 'hair.1'`,
    [A.org],
  );
  await c.query(`select character_options_seed($1)`, [A.org]);
  check(
    "25 seed is idempotent; a hidden row stays hidden after a second character_options_seed",
    (await rows(`select count(*)::int as n from character_colours where org_id = $1`, [A.org]))[0]
      .n === 23 &&
      (
        await rows(
          `select 1 from character_colours where org_id = $1 and builtin_key = 'hair.1' and hidden and name = 'Kept'`,
          [A.org],
        )
      ).length === 1,
  );
  const col25 = (
    /** @type {string} */ kind,
    /** @type {string} */ name,
    /** @type {string} */ hex = "#123456",
    /** @type {string | null} */ key = null,
  ) =>
    q(
      `insert into character_colours (org_id, kind, builtin_key, name, hex, sort) values ($1, $2, $3, $4, $5, 99)`,
      [A.org, kind, key, name, hex],
    );
  check(
    "25 duplicate name in one list, case and space insensitive (23505 character_colours_org_kind_name_key)",
    refused(await tx(col25("skin", "  SKIN 1 ")), "23505", "character_colours_org_kind_name_key"),
  );
  check(
    "25 same name in another list is allowed",
    (await tx(col25("shirt", "Skin 1"), false)) === null,
  );
  check(
    "25 bad kind refused (23514 character_colours_kind_check)",
    refused(await tx(col25("eyes", "X")), "23514", "character_colours_kind_check"),
  );
  check(
    "25 uppercase and short hex refused (23514 character_colours_hex_check)",
    refused(await tx(col25("skin", "Up", "#FFFFFF")), "23514", "character_colours_hex_check") &&
      refused(await tx(col25("skin", "Sh", "#fff")), "23514", "character_colours_hex_check"),
  );
  check(
    "25 blank and 41-char name refused (23514 character_colours_name_check)",
    refused(await tx(col25("skin", "  ")), "23514", "character_colours_name_check") &&
      refused(await tx(col25("skin", "x".repeat(41))), "23514", "character_colours_name_check"),
  );
  check(
    "25 duplicate builtin_key refused (23505 character_colours_org_builtin_key)",
    refused(
      await tx(col25("skin", "Dk", "#123456", "skin.0")),
      "23505",
      "character_colours_org_builtin_key",
    ),
  );
  check(
    "25 style 0 and duplicate style refused",
    refused(
      await tx(
        q(
          `insert into character_hair_styles (org_id, style_key, name, sort) values ($1, 0, 'Z', 9)`,
          [A.org],
        ),
      ),
      "23514",
      "character_hair_styles_style_key_check",
    ) &&
      refused(
        await tx(
          q(
            `insert into character_hair_styles (org_id, style_key, name, sort) values ($1, 1, 'Z', 9)`,
            [A.org],
          ),
        ),
        "23505",
        "character_hair_styles_org_style_key",
      ),
  );
  const v2 = (/** @type {string | null} */ v) =>
    q(`update members set pixel_look_v2 = $2::jsonb where id = $1`, [m1.id, v]);
  check(
    "25 pixel_look_v2 null/object accepted, array/string refused; members_pixel_look_check unchanged",
    (await tx(v2(null), false)) === null &&
      (await tx(v2('{"skin":"skin.0"}'), false)) === null &&
      refused(await tx(v2("[]")), "23514", "members_pixel_look_v2_check") &&
      refused(await tx(v2('"x"')), "23514", "members_pixel_look_v2_check") &&
      refused(
        await tx(
          q(
            `update members set pixel_look = '{"skin":0,"hair":0,"style":4,"shirt":0}'::jsonb where id = $1`,
            [m1.id],
          ),
        ),
        "23514",
        "members_pixel_look_check",
      ),
  );
  check(
    "25 catalogue: both tables have org_id not null and unique (org_id, id)",
    (
      await rows(
        `select table_name from information_schema.columns
         where table_schema = 'public' and column_name = 'org_id' and is_nullable = 'NO'
           and table_name in ('character_colours', 'character_hair_styles')`,
      )
    ).length === 2 &&
      (
        await rows(
          `select 1 from pg_constraint where contype = 'u'
           and conname in ('character_colours_org_id_key', 'character_hair_styles_org_id_key')`,
        )
      ).length === 2,
  );

  // 26 wardrobe items (GAME-017)
  const seed26 = [
    ["outfit", "uniform-red", "Red uniform", null, false, 0],
    ["outfit", "uniform-orange", "Orange uniform", null, false, 1],
    ["outfit", "casual", "Casual", null, true, 2],
    ["outfit", "ao-dai-red", "Red áo dài", null, false, 3, 200],
    ["outfit", "ao-dai-men", "Men's áo dài", null, false, 4, 200],
    ["outfit", "ao-dai-colour", "My colour áo dài", null, true, 5, 200],
    ["headwear", "peaked-cap", "Peaked cap", "trim", false, 0],
    ["headwear", "baseball-cap", "Baseball cap", "trim", false, 1],
    ["headwear", "khan-dong", "Khăn đóng", "full", false, 2, 200],
    ["headwear", "khan-man", "Mấn", "full", false, 3, 200],
    ["face", "glasses", "Glasses", null, false, 0],
    ["face", "sunglasses", "Sunglasses", null, false, 1],
  ];
  const itemsOk = async (/** @type {string} */ org) => {
    const m = await rows(
      `select wardrobe_seeded_at from character_option_catalogs where org_id = $1`,
      [org],
    );
    const it = await rows(
      `select slot, builtin_key, name, hair_mode, recolourable, sort, hidden, price from wardrobe_items
       where org_id = $1 and slot <> 'pet' order by builtin_key`,
      [org],
    );
    const want = [...seed26].sort((x, y) => String(x[1]).localeCompare(String(y[1])));
    return (
      m.length === 1 &&
      m[0].wardrobe_seeded_at !== null &&
      it.length === seed26.length &&
      it.every(
        (r, i) =>
          r.slot === want[i][0] &&
          r.builtin_key === want[i][1] &&
          r.name === want[i][2] &&
          r.hair_mode === want[i][3] &&
          r.recolourable === want[i][4] &&
          r.sort === want[i][5] &&
          r.price === (want[i][6] ?? null) &&
          r.hidden === false,
      )
    );
  };
  const orgs26 = (
    await rows(
      `select org_id from members union select org_id from rooms union select org_id from seats
       union select org_id from devices union select org_id from groups
       union select org_id from device_type_catalogs union select org_id from map_item_catalogs
       union select org_id from character_option_catalogs`,
    )
  ).map((r) => r.org_id);
  let all26 = orgs26.length > 0;
  // petOldOrg (stage 7), tetOrg and tetEditOrg (stage 18) carry deliberate edits; sections 46 and 26b check them.
  for (const o of orgs26)
    all26 = all26 && ([petOldOrg, tetOrg, tetEditOrg].includes(o) || (await itemsOk(o)));
  check(
    "26 every pre-existing org (marker present before this migration) and oldRoomOrg / stage2Org have wardrobe_seeded_at and the 12 items",
    all26 && (await itemsOk(oldRoomOrg)) && (await itemsOk(stage2Org)),
  );
  const newOrg26 = randomUUID();
  const oldInsert26 = await tx(
    q(
      `insert into members (org_id, sub, email, display_name) values ($1, $2, 'n26@simap.example', 'N26')`,
      [newOrg26, randomUUID()],
    ),
  );
  check(
    "26 previous-image member insert seeds 23 colours and 12 items",
    oldInsert26 === null && (await seedOk(newOrg26)) && (await itemsOk(newOrg26)),
  );
  const bareOrg26 = randomUUID();
  await c.query(`select wardrobe_items_seed($1)`, [bareOrg26]);
  check(
    "26 wardrobe_items_seed on an org with no marker seeds colours and items",
    (await seedOk(bareOrg26)) && (await itemsOk(bareOrg26)),
  );
  // 26b Tết clothing (GAME-058): the backfill adds missing keys only and never changes a row.
  for (const [org, want] of [
    [tetOrg, 5],
    [tetEditOrg, 4],
  ]) {
    const now = await rows(`select * from wardrobe_items where org_id = $1 order by id`, [org]);
    const old = tetSnapshots.get(org);
    const ids = new Set(old.map((/** @type {{ id: string }} */ r) => r.id));
    const added = now.filter((r) => !ids.has(r.id));
    check(
      `26b ${want === 5 ? "a seeded org gets the five" : "an org with an edited ao-dai-red gets the other four"} Tết items at 200, visible; its earlier rows are unchanged`,
      added.length === want &&
        added.every((r) => /^(ao-dai|khan)-/.test(r.builtin_key) && r.price === 200 && !r.hidden) &&
        JSON.stringify(now.filter((r) => ids.has(r.id))) === JSON.stringify(old),
    );
  }
  check("26b an unmarked org gets all 12 clothing items", await itemsOk(unmarkedOrg6));
  await c.query(
    `update wardrobe_items set hidden = true, name = 'Kept' where org_id = $1 and builtin_key = 'casual'`,
    [A.org],
  );
  await c.query(`select wardrobe_items_seed($1)`, [A.org]);
  await c.query(`select character_options_seed($1)`, [A.org]);
  check(
    "26 a hidden, renamed item survives a second wardrobe_items_seed and character_options_seed",
    (
      await rows(
        `select count(*)::int as n from wardrobe_items where org_id = $1 and slot <> 'pet'`,
        [A.org],
      )
    )[0].n === seed26.length &&
      (
        await rows(
          `select 1 from wardrobe_items where org_id = $1 and builtin_key = 'casual' and hidden and name = 'Kept'`,
          [A.org],
        )
      ).length === 1,
  );
  const item26 = (/** @type {Record<string, unknown>} */ o) => {
    const v = {
      slot: "face",
      key: "x-1",
      file: null,
      name: "N",
      mode: null,
      recol: false,
      ...o,
    };
    return q(
      `insert into wardrobe_items (org_id, slot, builtin_key, image_drive_file_id, name, hair_mode, recolourable, sort)
       values ($1, $2, $3, $4, $5, $6, $7, 99)`,
      [A.org, v.slot, v.key, v.file, v.name, v.mode, v.recol],
    );
  };
  const refuse26 = async (
    /** @type {Record<string, unknown>} */ o,
    /** @type {string} */ code,
    /** @type {string} */ name,
  ) => refused(await tx(item26(o)), code, name);
  check(
    "26 constraint refusals: slot, key format, source (neither / both), hair mode, recolour, name, duplicate key",
    (await refuse26({ slot: "hat" }, "23514", "wardrobe_items_slot_check")) &&
      (await refuse26({ key: "Bad_Key" }, "23514", "wardrobe_items_builtin_key_check")) &&
      (await refuse26({ key: null }, "23514", "wardrobe_items_source_check")) &&
      (await refuse26({ file: "f1" }, "23514", "wardrobe_items_source_check")) &&
      (await refuse26({ mode: "trim" }, "23514", "wardrobe_items_slot_hair_mode_check")) &&
      (await refuse26({ slot: "headwear" }, "23514", "wardrobe_items_slot_hair_mode_check")) &&
      (await refuse26(
        { slot: "headwear", mode: "bald" },
        "23514",
        "wardrobe_items_hair_mode_check",
      )) &&
      (await refuse26(
        { slot: "headwear", mode: "full", recol: true },
        "23514",
        "wardrobe_items_recolour_check",
      )) &&
      (await refuse26({ recol: true }, "23514", "wardrobe_items_recolour_check")) &&
      (await refuse26({ name: "  " }, "23514", "wardrobe_items_name_check")) &&
      (await refuse26({ name: "x".repeat(41) }, "23514", "wardrobe_items_name_check")) &&
      (await refuse26({ key: "glasses" }, "23505", "wardrobe_items_org_builtin_key")),
  );
  check(
    "26 an uploaded-style row (image_drive_file_id, no builtin_key) is accepted",
    (await tx(item26({ key: null, file: "drive-1" }), false)) === null,
  );
  check(
    "26 catalogue: org_id not null, unique (org_id, id), wardrobe_seeded_at nullable timestamptz, members trigger",
    (
      await rows(
        `select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'wardrobe_items'
           and column_name = 'org_id' and is_nullable = 'NO'`,
      )
    ).length === 1 &&
      (await rows(`select 1 from pg_constraint where conname = 'wardrobe_items_org_id_key'`))
        .length === 1 &&
      (
        await rows(
          `select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'character_option_catalogs'
             and column_name = 'wardrobe_seeded_at' and is_nullable = 'YES'
             and data_type = 'timestamp with time zone'`,
        )
      ).length === 1 &&
      (await rows(`select 1 from pg_trigger where tgname = 'members_seed_wardrobe_items_trg'`))
        .length === 1,
  );

  // 27 pixel look copy (GAME-020): the stage 3 index looks were copied in the same run that seeded the catalogs
  const copyAfter = await rows(
    "select id, org_id, pixel_look, pixel_look_v2, updated_at from members where org_id = any($1) order by id",
    [[copyOrg1, copyOrg2]],
  );
  const seededId = async (/** @type {string} */ org, /** @type {string} */ key) =>
    (
      await rows("select id from character_colours where org_id = $1 and builtin_key = $2", [
        org,
        key,
      ])
    )[0]?.id;
  const styleId = async (/** @type {string} */ org, /** @type {number} */ key) =>
    (
      await rows("select id from character_hair_styles where org_id = $1 and style_key = $2", [
        org,
        key,
      ])
    )[0]?.id;
  let copiedOk = true;
  for (const m of copyAfter.filter((r) => r.pixel_look !== null)) {
    const l = m.pixel_look;
    const want = {
      skin: await seededId(m.org_id, `skin.${l.skin}`),
      hair: await seededId(m.org_id, `hair.${l.hair}`),
      style: await styleId(m.org_id, l.style),
      shirt: await seededId(m.org_id, `shirt.${l.shirt}`),
      pants: await seededId(m.org_id, "pants.0"),
    };
    copiedOk &&=
      JSON.stringify(Object.entries(m.pixel_look_v2 ?? {}).sort()) ===
      JSON.stringify(Object.entries(want).sort());
  }
  check("27 copied looks equal the org's seeded rows per key", copiedOk && copyAfter.length === 5);
  check(
    "27 null look stays null",
    copyAfter.find((m) => m.id === copyMembers.c1c)?.pixel_look_v2 === null,
  );
  check(
    "27 pixel_look values unchanged and members_pixel_look_check present",
    JSON.stringify(copyAfter.map((m) => m.pixel_look)) ===
      JSON.stringify(copyBefore.map((m) => m.pixel_look)) &&
      (await rows(`select 1 from pg_constraint where conname = 'members_pixel_look_check'`))
        .length === 1,
  );
  check(
    "27 updated_at unchanged",
    JSON.stringify(copyAfter.map((m) => m.updated_at)) ===
      JSON.stringify(copyBefore.map((m) => m.updated_at)),
  );
  const copyRows = await rows(
    "select member_id, pixel_look, pixel_look_v2_before, pixel_look_v2_after from members_pixel_look_copy where org_id = any($1)",
    [[copyOrg1, copyOrg2]],
  );
  check(
    "27 copy table rows = members with a look, after = v2",
    copyRows.length === 4 &&
      copyRows.every(
        (r) =>
          r.pixel_look_v2_before === null &&
          JSON.stringify(r.pixel_look_v2_after) ===
            JSON.stringify(copyAfter.find((m) => m.id === r.member_id)?.pixel_look_v2),
      ),
  );
  check(
    "27 members_pixel_look_copy has org_id not null and pk (org_id, member_id)",
    (
      await rows(
        `select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'members_pixel_look_copy'
           and column_name = 'org_id' and is_nullable = 'NO'`,
      )
    ).length === 1 &&
      (
        await rows(
          `select 1 from pg_constraint where conname = 'members_pixel_look_copy_pkey' and contype = 'p'
             and (select array_agg(attname::text order by k.ord) from unnest(conkey) with ordinality k(attnum, ord)
                  join pg_attribute a on a.attrelid = conrelid and a.attnum = k.attnum) = array['org_id', 'member_id']`,
        )
      ).length === 1,
  );

  // 28 org settings (SIM-136)
  const set28 = (/** @type {string | null} */ season, /** @type {string} */ org = randomUUID()) =>
    q(`insert into org_settings (org_id, season) values ($1, $2)`, [org, season]);
  check(
    "28 org_settings columns exist",
    (
      await rows(
        `select column_name from information_schema.columns where table_name = 'org_settings'`,
      )
    ).length === 6,
  );
  check(
    "28c maintenance_enabled is boolean, not null, default false (SIM-271)",
    (
      await rows(
        `select 1 from information_schema.columns where table_name = 'org_settings'
           and column_name = 'maintenance_enabled' and data_type = 'boolean' and is_nullable = 'NO'
           and column_default = 'false'`,
      )
    ).length === 1,
  );
  check(
    "28 null, 'christmas' and 'new-year-2027' accepted",
    (await tx(async () => {
      await set28(null)();
      await set28("christmas")();
      await set28("new-year-2027")();
    }, false)) === null,
  );
  for (const bad of ["Christmas", "", " christmas", "9tet", "snow_day", "a".repeat(33)]) {
    check(
      `28 season '${bad}' refused (23514 org_settings_season_check)`,
      refused(await tx(set28(bad)), "23514", "org_settings_season_check"),
    );
  }
  check(
    "28 duplicate org_id refused (23505 org_settings_pkey)",
    refused(
      await tx(async () => {
        const org = randomUUID();
        await set28(null, org)();
        await set28("christmas", org)();
      }),
      "23505",
      "org_settings_pkey",
    ),
  );

  // 28c org settings maintenance (SIM-271)
  {
    const org = randomUUID();
    await q(`insert into org_settings (org_id) values ($1)`, [org])();
    check(
      "28c maintenance_enabled false for a row inserted without it",
      (await rows(`select maintenance_enabled as m from org_settings where org_id = $1`, [org]))[0]
        ?.m === false,
    );
    await q(`delete from org_settings where org_id = $1`, [org])();
    check(
      "28c maintenance_enabled null refused (23502)",
      refused(
        await tx(
          q(`insert into org_settings (org_id, maintenance_enabled) values ($1, null)`, [
            randomUUID(),
          ]),
        ),
        "23502",
      ),
    );
  }

  // 28b org settings effects (SIM-141)
  const setEff = (/** @type {string} */ lit) =>
    q(`insert into org_settings (org_id, effects) values ($1, ${lit}::text[])`, [randomUUID()]);
  {
    const org = randomUUID();
    await q(`insert into org_settings (org_id) values ($1)`, [org])();
    check(
      "28 effects default '{}' for a row inserted without it",
      (await rows(`select effects::text as e from org_settings where org_id = $1`, [org]))[0]?.e ===
        "{}",
    );
    await q(`delete from org_settings where org_id = $1`, [org])();
  }
  check(
    "28 effects null refused (23502)",
    refused(
      await tx(q(`insert into org_settings (org_id, effects) values ($1, null)`, [randomUUID()])),
      "23502",
    ),
  );
  check(
    "28 effects '{}', '{snowfall,season-cursor}', '{future-kind}' accepted",
    (await tx(async () => {
      await setEff(`'{}'`)();
      await setEff(`'{snowfall,season-cursor}'`)();
      await setEff(`'{future-kind}'`)();
    }, false)) === null,
  );
  for (const bad of [
    `'{Snowfall}'`,
    `'{""}'`,
    `'{"a b"}'`,
    `'{"a,b"}'`,
    `'{NULL}'`,
    `'{snow_fall}'`,
    `'{9tet}'`,
    `array['${"a".repeat(33)}']`,
    `array['a','b','c','d','e','f','g','h','i']`,
    `'{{snowfall}}'`,
  ]) {
    check(
      `28 effects ${bad.slice(0, 40)} refused (23514 org_settings_effects_check)`,
      refused(await tx(setEff(bad)), "23514", "org_settings_effects_check"),
    );
  }

  // 29 map items custom (SIM-140.3)
  {
    const org = randomUUID();
    await q(`select map_items_seed($1)`, [org])();
    const cols = (
      await rows(
        `select table_name || '.' || column_name as c from information_schema.columns
         where (table_name = 'map_items' and column_name in ('origin','kind','blocks','directional','created_by'))
            or (table_name = 'map_item_catalogs' and column_name = 'custom_seq')`,
      )
    ).map((r) => r.c);
    check("29 the five map_items columns and custom_seq exist", cols.length === 6);
    check(
      "29 existing library rows: origin library, custom columns null; catalogs custom_seq 0",
      (
        await rows(
          `select 1 from map_items where org_id = $1 and (origin <> 'library' or kind is not null
             or blocks is not null or directional is not null or created_by is not null)`,
          [org],
        )
      ).length === 0 &&
        (await rows(`select custom_seq from map_item_catalogs where org_id = $1`, [org]))[0]
          ?.custom_seq === 0,
    );
    check(
      "29 old-shape 6-column insert and an old-image update still succeed",
      (await tx(async () => {
        await c.query(
          `insert into map_items (org_id, builtin_key, name, group_name, w, h) values ($1, 'old.shape', 'old shape', 'prop', 1, 1)`,
          [org],
        );
        await c.query(
          `update map_items set name = 'old shape 2' where org_id = $1 and builtin_key = 'old.shape'`,
          [org],
        );
      }, false)) === null,
    );
    const custom = (
      /** @type {string} */ key,
      /** @type {string} */ origin,
      /** @type {string} */ kind,
      /** @type {string} */ blocks,
      /** @type {string} */ dir,
      /** @type {string} */ by,
      w = 1,
      h = 1,
    ) =>
      q(
        `insert into map_items (org_id, builtin_key, name, group_name, w, h, origin, kind, blocks, directional, created_by)
         values ($1, $2, $2, 'custom', $3, $4, $5, ${kind}, ${blocks}, ${dir}, ${by})`,
        [org, key, w, h, origin],
      );
    const uid = `'${randomUUID()}'::uuid`;
    check(
      "29 a valid custom row of each kind is accepted",
      (await tx(async () => {
        await custom("custom.1", "custom", "'furniture'", "true", "false", uid, 2, 1)();
        await custom("custom.2", "custom", "'wall'", "false", "true", uid)();
        await custom("custom.3", "custom", "'floor'", "false", "false", uid)();
      }, false)) === null,
    );
    /** @type {[string, ReturnType<typeof custom>, string][]} */
    const bad = [
      [
        "origin other",
        custom("other.1", "other", "null", "null", "null", "null"),
        "map_items_origin_check",
      ],
      [
        "library row custom.1",
        custom("custom.1", "library", "null", "null", "null", "null"),
        "map_items_custom_key_check",
      ],
      [
        "custom row plant.x",
        custom("plant.x", "custom", "'wall'", "false", "false", uid),
        "map_items_custom_key_check",
      ],
      [
        "custom.0",
        custom("custom.0", "custom", "'wall'", "false", "false", uid),
        "map_items_custom_key_check",
      ],
      [
        "custom.01",
        custom("custom.01", "custom", "'wall'", "false", "false", uid),
        "map_items_custom_key_check",
      ],
      [
        "library row with kind",
        custom("lib.k", "library", "'wall'", "null", "null", "null"),
        "map_items_custom_cols_check",
      ],
      [
        "custom kind null",
        custom("custom.5", "custom", "null", "false", "false", uid),
        "map_items_custom_cols_check",
      ],
      [
        "custom kind chair",
        custom("custom.5", "custom", "'chair'", "false", "false", uid),
        "map_items_custom_cols_check",
      ],
      [
        "custom blocks null",
        custom("custom.5", "custom", "'wall'", "null", "false", uid),
        "map_items_custom_cols_check",
      ],
      [
        "custom directional null",
        custom("custom.5", "custom", "'wall'", "false", "null", uid),
        "map_items_custom_cols_check",
      ],
      [
        "custom created_by null",
        custom("custom.5", "custom", "'wall'", "false", "false", "null"),
        "map_items_custom_cols_check",
      ],
      [
        "floor that blocks",
        custom("custom.5", "custom", "'floor'", "true", "false", uid),
        "map_items_custom_floor_check",
      ],
      [
        "floor directional",
        custom("custom.5", "custom", "'floor'", "false", "true", uid),
        "map_items_custom_floor_check",
      ],
      [
        "floor 2x1",
        custom("custom.5", "custom", "'floor'", "false", "false", uid, 2, 1),
        "map_items_custom_floor_check",
      ],
    ];
    for (const [name, stmt, constraint] of bad) {
      check(
        `29 ${name} refused (23514 ${constraint})`,
        refused(await tx(stmt), "23514", constraint),
      );
    }
    for (const n of [-1, 1000000000]) {
      check(
        `29 custom_seq ${n} refused (23514)`,
        refused(
          await tx(q(`update map_item_catalogs set custom_seq = $2 where org_id = $1`, [org, n])),
          "23514",
          "map_item_catalogs_custom_seq_check",
        ),
      );
    }
    await custom("custom.1", "custom", "'furniture'", "true", "false", uid, 2, 1)();
    await q(`select map_items_seed($1)`, [org])();
    check(
      "29 map_items_seed leaves a custom row untouched",
      (
        await rows(`select kind, w from map_items where org_id = $1 and builtin_key = 'custom.1'`, [
          org,
        ])
      )
        .map((r) => `${r.kind}${r.w}`)
        .join() === "furniture2",
    );
    await q(`delete from map_items where org_id = $1`, [org])();
    await q(`delete from map_item_catalogs where org_id = $1`, [org])();
  }

  // 30 seat sets hardening (SIM-121)
  {
    const KEPT = "seat_sets_default_kept";
    const defCount = async (/** @type {string} */ org) =>
      (await c.query(`select count(*)::int n from seat_sets where org_id = $1`, [org])).rows[0].n;
    const member = (/** @type {string} */ org) =>
      q(
        `insert into members (org_id, sub, email, display_name) values ($1, $2, 'n@simap.example', 'N')`,
        [org, randomUUID()],
      );
    check(
      "30 seat_sets_guard_default_trg exists",
      (
        await c.query(
          `select 1 from pg_trigger t join pg_class r on r.oid = t.tgrelid
            where t.tgname = 'seat_sets_guard_default_trg' and r.relname = 'seat_sets' and not t.tgisinternal`,
        )
      ).rowCount === 1,
    );
    check(
      `30 default set delete refused (55000 ${KEPT})`,
      refused(
        await tx(q(`delete from seat_sets where org_id = $1 and is_default`, [A.org])),
        "55000",
        KEPT,
      ),
    );
    check(
      `30 default set un-default refused (55000 ${KEPT})`,
      refused(
        await tx(
          q(`update seat_sets set is_default = false where org_id = $1 and is_default`, [A.org]),
        ),
        "55000",
        KEPT,
      ),
    );
    check(
      `30 default set org move refused (55000 ${KEPT})`,
      refused(
        await tx(
          q(`update seat_sets set org_id = $2 where org_id = $1 and is_default`, [A.org, B.org]),
        ),
        "55000",
        KEPT,
      ),
    );
    check(
      "30 previous-image edit of the default (name, hidden=false) succeeds",
      (await tx(
        q(
          `update seat_sets set name = 'Main', hidden = false, updated_at = now() where org_id = $1 and is_default`,
          [A.org],
        ),
        false,
      )) === null,
    );
    check(
      "30 non-default set delete succeeds",
      (await tx(async () => {
        await c.query(
          `insert into seat_sets (org_id, name, mode, desk_key, chair_key) values ($1, 'Tmp30', 'desk', 'desk.single', null)`,
          [A.org],
        );
        await c.query(`delete from seat_sets where org_id = $1 and name = 'Tmp30'`, [A.org]);
      }, false)) === null,
    );
    const org30 = randomUUID();
    await member(org30)();
    await c.query(`update seat_sets set name = 'Main' where org_id = $1 and is_default`, [org30]);
    await member(org30)();
    check(
      "30 member insert in an org with a renamed default adds no set",
      (await defCount(org30)) === 1,
    );
    const clash = randomUUID();
    check(
      `30 non-default Standard with no default: seed raises 23505 seat_sets_org_name_key`,
      refused(
        await tx(async () => {
          await c.query(`select map_items_seed($1)`, [clash]);
          await c.query(
            `insert into seat_sets (org_id, name, mode, desk_key, chair_key) values ($1, 'Standard', 'desk', 'desk.single', null)`,
            [clash],
          );
          await c.query(`select seat_sets_seed($1)`, [clash]);
        }, false),
        "23505",
        "seat_sets_org_name_key",
      ),
    );
    check(
      "30 previous-image member insert succeeds",
      (await tx(member(randomUUID()), false)) === null,
    );
  }

  // 31 seat sets seed lock (SIM-150)
  {
    const lockRows = (await c.query(`select prosrc from pg_proc where proname = 'seat_sets_seed'`))
      .rows;
    check(
      "31 seat_sets_seed takes the per-org advisory lock",
      lockRows.length === 1 &&
        String(lockRows[0].prosrc).includes(
          "pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text))",
        ),
    );
    const org31 = randomUUID();
    const held = () =>
      c.query(
        `select count(*)::int n from pg_locks
          where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 2
            and classid::bigint = (hashtext('seat_sets_seed')::bigint & 4294967295)
            and objid::bigint = (hashtext($1::text)::bigint & 4294967295)`,
        [org31],
      );
    let heldInTx = -1;
    await tx(async () => {
      await c.query(`select seat_sets_seed($1)`, [org31]);
      heldInTx = (await held()).rows[0].n;
    }, false);
    check("31 seed holds the org lock until the transaction ends", heldInTx === 1);
    check("31 lock released after rollback", (await held()).rows[0].n === 0);
  }

  // 32 music (SIM-153)
  {
    const b32 = seedRows(B);
    const roomB32 = b32.uid("5", 1);
    const actor = randomUUID();
    const trackCols = `org_id, title, artist, format, duration_ms, size_bytes, drive_file_id, etag,
      licence_confirmed_by, licence_confirmed_at, uploaded_by`;
    const newTrack = async (
      /** @type {string} */ org,
      /** @type {Record<string, unknown>} */ o = {},
    ) => {
      const v = {
        title: "Track",
        artist: null,
        format: "mp3",
        duration_ms: 1000,
        size_bytes: 1000,
        drive_file_id: `drive${randomUUID().replaceAll("-", "")}`,
        etag: "a".repeat(64),
        ...o,
      };
      return (
        await c.query(
          `insert into music_tracks (${trackCols})
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), $9) returning id`,
          [
            org,
            v.title,
            v.artist,
            v.format,
            v.duration_ms,
            v.size_bytes,
            v.drive_file_id,
            v.etag,
            actor,
          ],
        )
      ).rows[0].id;
    };
    const entry = (
      /** @type {string} */ org,
      /** @type {string} */ room,
      /** @type {string} */ track,
      /** @type {number} */ pos,
    ) =>
      q(
        `insert into jukebox_playlist_entries (org_id, room_id, track_id, position) values ($1, $2, $3, $4)`,
        [org, room, track, pos],
      );
    check(
      "32 music tables and rooms.music_lounge exist",
      (
        await rows(
          `select 1 from information_schema.tables where table_name in ('music_tracks', 'jukebox_playlist_entries')`,
        )
      ).length === 2 &&
        (
          await rows(
            `select 1 from information_schema.columns where table_name = 'rooms' and column_name = 'music_lounge'
               and is_nullable = 'NO' and data_type = 'boolean' and column_default = 'false'`,
          )
        ).length === 1,
    );
    const bad = [
      ["title ''", { title: "" }, "music_tracks_title_check"],
      [
        "title 101 code points (emoji)",
        { title: "\u{1F3B5}".repeat(101) },
        "music_tracks_title_check",
      ],
      ["title with outer space", { title: " x" }, "music_tracks_title_check"],
      [
        "artist 101 code points (emoji)",
        { artist: "\u{1F3B5}".repeat(101) },
        "music_tracks_artist_check",
      ],
      ["artist ''", { artist: "" }, "music_tracks_artist_check"],
      ["format 'wav'", { format: "wav" }, "music_tracks_format_check"],
      ["duration 0", { duration_ms: 0 }, "music_tracks_duration_check"],
      ["size 0", { size_bytes: 0 }, "music_tracks_size_check"],
      ["drive id 'bad'", { drive_file_id: "bad" }, "music_tracks_drive_file_check"],
      ["etag 'x'", { etag: "x" }, "music_tracks_etag_check"],
    ];
    for (const [
      label,
      o,
      constraint,
    ] of /** @type {[string, Record<string, unknown>, string][]} */ (bad)) {
      check(
        `32 music_tracks ${label} refused (23514, ${constraint})`,
        refused(await tx(async () => void (await newTrack(A.org, o))), "23514", constraint),
      );
    }
    check(
      "32 title of 100 code points (emoji) and artist NULL accepted",
      (await tx(
        async () => void (await newTrack(A.org, { title: "\u{1F3B5}".repeat(100) })),
        false,
      )) === null,
    );
    const trackA = await newTrack(A.org);
    const trackA2 = await newTrack(A.org);
    const trackB = await newTrack(B.org);
    check(
      "32 music_tracks delete refused (55000 music_tracks_never_deleted)",
      refused(
        await tx(q(`delete from music_tracks where org_id = $1 and id = $2`, [A.org, trackA])),
        "55000",
        "music_tracks_never_deleted",
      ),
    );
    check(
      "32 duplicate drive_file_id in one org refused (23505), allowed in another org",
      refused(
        await tx(async () => {
          await newTrack(A.org, { drive_file_id: "samefile12345" });
          await newTrack(A.org, { drive_file_id: "samefile12345" });
        }),
        "23505",
        "music_tracks_org_drive_file_key",
      ) &&
        (await tx(async () => {
          await newTrack(A.org, { drive_file_id: "samefile12345" });
          await newTrack(B.org, { drive_file_id: "samefile12345" });
        }, false)) === null,
    );
    check(
      "32 with the guard disabled in a rolled-back tx, deleting a track that has an entry raises 23503",
      refused(
        await tx(async () => {
          await entry(A.org, roomA, trackA, 0)();
          await c.query(`alter table music_tracks disable trigger music_tracks_never_deleted_trg`);
          await c.query(`delete from music_tracks where org_id = $1 and id = $2`, [A.org, trackA]);
        }, false),
        "23503",
        "jukebox_playlist_entries_track_fkey",
      ),
    );
    check(
      "32 same (org, room, track) twice refused (23505 jukebox_playlist_entries_pkey)",
      refused(
        await tx(async () => {
          await entry(A.org, roomA, trackA, 0)();
          await entry(A.org, roomA, trackA, 1)();
        }),
        "23505",
        "jukebox_playlist_entries_pkey",
      ),
    );
    check(
      "32 same (org, room, position) twice refused (23505 jukebox_playlist_entries_org_room_position_key)",
      refused(
        await tx(async () => {
          await entry(A.org, roomA, trackA, 0)();
          await entry(A.org, roomA, trackA2, 0)();
        }),
        "23505",
        "jukebox_playlist_entries_org_room_position_key",
      ),
    );
    check(
      "32 position 100 and -1 refused (23514)",
      refused(
        await tx(entry(A.org, roomA, trackA, 100)),
        "23514",
        "jukebox_playlist_entries_position_check",
      ) &&
        refused(
          await tx(entry(A.org, roomA, trackA, -1)),
          "23514",
          "jukebox_playlist_entries_position_check",
        ),
    );
    check(
      "32 swapping two positions in one UPDATE succeeds",
      (await tx(async () => {
        await entry(A.org, roomA, trackA, 0)();
        await entry(A.org, roomA, trackA2, 1)();
        await c.query(
          `update jukebox_playlist_entries set position = 1 - position where org_id = $1 and room_id = $2`,
          [A.org, roomA],
        );
        const r = await rows(
          `select track_id from jukebox_playlist_entries where org_id = $1 and room_id = $2 order by position`,
          [A.org, roomA],
        );
        if (r[0].track_id !== trackA2 || r[1].track_id !== trackA) throw new Error("not swapped");
      }, false)) === null,
    );
    check(
      "32 two-statement swap after set constraints ... deferred succeeds",
      (await tx(async () => {
        await entry(A.org, roomA, trackA, 0)();
        await entry(A.org, roomA, trackA2, 1)();
        await c.query(`set constraints jukebox_playlist_entries_org_room_position_key deferred`);
        await c.query(
          `update jukebox_playlist_entries set position = 1 where org_id = $1 and room_id = $2 and track_id = $3`,
          [A.org, roomA, trackA],
        );
        await c.query(
          `update jukebox_playlist_entries set position = 0 where org_id = $1 and room_id = $2 and track_id = $3`,
          [A.org, roomA, trackA2],
        );
      }, true)) === null &&
        (await rows(`select 1 from jukebox_playlist_entries where org_id = $1`, [A.org])).length ===
          2,
    );
    await c.query(`delete from jukebox_playlist_entries where org_id = $1`, [A.org]);
    check(
      "32 entry with org A room and org B track refused (23503)",
      refused(
        await tx(entry(A.org, roomA, trackB, 0)),
        "23503",
        "jukebox_playlist_entries_track_fkey",
      ),
    );
    check(
      "32 entry with org B room and org A track refused (23503)",
      refused(
        await tx(entry(A.org, roomB32, trackA, 0)),
        "23503",
        "jukebox_playlist_entries_room_fkey",
      ) &&
        refused(
          await tx(entry(B.org, roomB32, trackA, 0)),
          "23503",
          "jukebox_playlist_entries_track_fkey",
        ),
    );
    check(
      "32 room delete removes its entries",
      (await tx(async () => {
        const room = (
          await c.query(
            `insert into rooms (org_id, code, name) values ($1, 'MUS-32', 'Music room') returning id`,
            [A.org],
          )
        ).rows[0].id;
        await entry(A.org, room, trackA, 0)();
        await c.query(`delete from rooms where org_id = $1 and id = $2`, [A.org, room]);
        const left = await rows(`select 1 from jukebox_playlist_entries where org_id = $1`, [
          A.org,
        ]);
        if (left.length !== 0) throw new Error("entries left");
      }, false)) === null,
    );
    check(
      "32 rooms.music_lounge is false on the stage-1 OLD room and on a new room",
      (await rows(`select music_lounge from rooms where id = $1`, [oldRoom])).every(
        (r) => r.music_lounge === false,
      ) &&
        (await rows(`select music_lounge from rooms where id = $1`, [roomA])).every(
          (r) => r.music_lounge === false,
        ),
    );

    // 32b tombstone and source (SIM-183)
    {
      const colRows = async (/** @type {string} */ col) =>
        await rows(
          `select data_type, is_nullable, column_default from information_schema.columns
           where table_name = 'music_tracks' and column_name = $1`,
          [col],
        );
      const [dAt] = await colRows("deleted_at");
      const [dBy] = await colRows("deleted_by");
      check(
        "32b music_tracks.deleted_at (timestamptz) and deleted_by (uuid) exist, nullable, no default",
        dAt?.data_type === "timestamp with time zone" &&
          dAt.is_nullable === "YES" &&
          dAt.column_default === null &&
          dBy?.data_type === "uuid" &&
          dBy.is_nullable === "YES" &&
          dBy.column_default === null,
      );
      const [src] = await colRows("source");
      check(
        "32b music_tracks.source is text, not null, default 'admin'",
        src?.data_type === "text" &&
          src.is_nullable === "NO" &&
          src.column_default === "'admin'::text",
      );
      const fresh = await newTrack(A.org);
      const fr = (
        await rows(`select deleted_at, deleted_by, source from music_tracks where id = $1`, [fresh])
      )[0];
      check(
        "32b insert with the SIM-153 column list leaves deleted_at/deleted_by null and source 'admin'",
        fr.deleted_at === null && fr.deleted_by === null && fr.source === "admin",
      );
      check(
        "32b source 'lounge' accepted",
        (await tx(q(`update music_tracks set source = 'lounge' where id = $1`, [fresh]), false)) ===
          null,
      );
      check(
        "32b source outside admin/lounge refused (23514 music_tracks_source_check)",
        refused(
          await tx(q(`update music_tracks set source = 'guest' where id = $1`, [fresh])),
          "23514",
          "music_tracks_source_check",
        ) &&
          refused(
            await tx(q(`update music_tracks set source = 'Admin' where id = $1`, [fresh])),
            "23514",
            "music_tracks_source_check",
          ),
      );
      check(
        "32b source null refused (23502)",
        refused(
          await tx(q(`update music_tracks set source = null where id = $1`, [fresh])),
          "23502",
          undefined,
        ),
      );
      check(
        "32b one-sided deleted_at refused (23514 music_tracks_deleted_check)",
        refused(
          await tx(q(`update music_tracks set deleted_at = now() where id = $1`, [fresh])),
          "23514",
          "music_tracks_deleted_check",
        ),
      );
      check(
        "32b one-sided deleted_by refused (23514 music_tracks_deleted_check)",
        refused(
          await tx(q(`update music_tracks set deleted_by = $2 where id = $1`, [fresh, actor])),
          "23514",
          "music_tracks_deleted_check",
        ),
      );
      check(
        "32b null/null and set/set accepted (insert and update)",
        (await tx(
          q(`update music_tracks set deleted_at = now(), deleted_by = $2 where id = $1`, [
            fresh,
            actor,
          ]),
          false,
        )) === null,
      );
      check(
        "32b deleting a tombstoned track refused (55000 music_tracks_never_deleted)",
        refused(
          await tx(async () => {
            await c.query(
              `update music_tracks set deleted_at = now(), deleted_by = $2 where id = $1`,
              [fresh, actor],
            );
            await c.query(`delete from music_tracks where id = $1`, [fresh]);
          }),
          "55000",
          "music_tracks_never_deleted",
        ),
      );
      check(
        "32b music_tracks_org_member_live_idx is (org_id, uploaded_by, source) INCLUDE (size_bytes) WHERE (deleted_at IS NULL)",
        (
          await rows(
            `select indexdef from pg_indexes where tablename = 'music_tracks' and indexname = 'music_tracks_org_member_live_idx'`,
          )
        )[0]?.indexdef.includes(
          "(org_id, uploaded_by, source) INCLUDE (size_bytes) WHERE (deleted_at IS NULL)",
        ) === true,
      );
    }
  }

  // 33 points ledger and settings (SIM-145)
  {
    const pl = (
      /** @type {{ org?: string, member?: string, source?: string, amount?: number, ref?: string, reason?: string | null, actor?: string, reverses?: string | null, createdAt?: string, earnMonth?: string }} */ o,
    ) => {
      const source = o.source ?? "grant";
      const neg = ["purchase", "reversal", "music_upload", "music_queue", "music_skip"].includes(
        source,
      );
      return c
        .query(
          `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, created_at, earn_month)
           values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce($9::timestamptz, now()), coalesce($10::date, '2000-01-01'))
           returning id, earn_month::text as m`,
          [
            o.org ?? A.org,
            o.member ?? m1.id,
            o.amount ?? (neg ? -5 : 5),
            source,
            o.ref ?? `r-${Math.random()}`,
            o.reason === undefined
              ? source === "grant" || source === "reversal"
                ? "because"
                : null
              : o.reason,
            o.actor ?? "system",
            o.reverses ?? null,
            o.createdAt ?? null,
            o.earnMonth ?? null,
          ],
        )
        .then((r) => r.rows[0]);
    };
    const plq = (/** @type {Parameters<typeof pl>[0]} */ o) => async () => {
      await pl(o);
    };
    const refusedPl = async (
      /** @type {Parameters<typeof pl>[0]} */ o,
      /** @type {string} */ code,
      /** @type {string} */ constraint,
    ) => refused(await tx(plq(o), false), code, constraint);
    const reversalOf = async (
      /** @type {Parameters<typeof pl>[0]} */ base,
      /** @type {Parameters<typeof pl>[0]} */ rev,
      /** @type {string} */ code,
      /** @type {string} */ constraint,
    ) =>
      refused(
        await tx(async () => {
          const g = await pl(base);
          await pl({ source: "reversal", reverses: g.id, ...rev });
        }, false),
        code,
        constraint,
      );
    const names = async (/** @type {string} */ sql) => (await rows(sql)).map((r) => r.n).sort();

    const wantConstraints = [
      "points_ledger_pkey",
      "points_ledger_org_id_key",
      "points_ledger_org_member_source_ref_key",
      "points_ledger_member_fkey",
      "points_ledger_reverses_fkey",
      "points_ledger_amount_check",
      "points_ledger_source_check",
      "points_ledger_reversal_check",
      "points_ledger_sign_check",
      "points_ledger_ref_check",
      "points_ledger_reason_check",
      "points_ledger_actor_check",
      "points_ledger_earn_month_check",
      "points_settings_pkey",
      "points_settings_points_check",
      "points_settings_caps_check",
      "points_settings_cutoff_check",
      "points_settings_kudos_check",
      "points_settings_manager_budget_check",
      "points_settings_checkin_points_check",
      "points_settings_music_prices_check",
    ];
    check(
      "33 both tables, named constraints, indexes and triggers exist",
      (
        await rows(
          `select 1 from pg_class where relname in ('points_ledger', 'points_settings') and relkind = 'r'`,
        )
      ).length === 2 &&
        (await rows(`select 1 from pg_constraint where conname = any($1)`, [wantConstraints]))
          .length === wantConstraints.length &&
        (
          await rows(
            `select 1 from pg_indexes where indexname in ('points_ledger_org_reverses_key',
               'points_ledger_org_member_created_idx', 'points_ledger_org_month_member_idx')`,
          )
        ).length === 3 &&
        (
          await names(
            `select tgname as n from pg_trigger where tgrelid = 'points_ledger'::regclass and not tgisinternal`,
          )
        ).join() ===
          "points_ledger_before_insert_trg,points_ledger_no_change_trg,points_ledger_no_truncate_trg",
    );

    check(
      "33 checkin row inserts; checkin and checkin_early with the same ref both insert",
      (await tx(async () => {
        await pl({ source: "checkin", ref: "2026-12-09" });
        await pl({ source: "checkin_early", ref: "2026-12-09" });
      }, false)) === null,
    );
    check(
      "33 second checkin with the same ref refused (23505)",
      refused(
        await tx(async () => {
          await pl({ source: "checkin", ref: "2026-12-09" });
          await pl({ source: "checkin", ref: "2026-12-09" });
        }, false),
        "23505",
        "points_ledger_org_member_source_ref_key",
      ),
    );
    check(
      "33 checkin row reverses once; a second reversal refused (23505)",
      (await tx(async () => {
        const g = await pl({ source: "checkin", ref: "2026-12-09" });
        await pl({ source: "reversal", reverses: g.id });
      }, false)) === null &&
        refused(
          await tx(async () => {
            const g = await pl({ source: "checkin", ref: "2026-12-09" });
            await pl({ source: "reversal", reverses: g.id });
            await pl({ source: "reversal", reverses: g.id });
          }, false),
          "23505",
          "points_ledger_org_reverses_key",
        ),
    );
    check(
      "33 amount 0 refused",
      await refusedPl({ amount: 0 }, "23514", "points_ledger_amount_check"),
    );
    check(
      "33 unknown source refused",
      await refusedPl({ source: "bonus" }, "23514", "points_ledger_source_check"),
    );
    check(
      "33 reversal without reverses refused",
      await refusedPl({ source: "reversal" }, "23514", "points_ledger_reversal_check"),
    );
    check(
      "33 non-reversal with reverses refused",
      await reversalOf({}, { source: "grant", amount: 5 }, "23514", "points_ledger_reversal_check"),
    );
    check(
      "33 wrong sign refused (grant -5)",
      await refusedPl({ amount: -5 }, "23514", "points_ledger_sign_check"),
    );
    check(
      "33 wrong sign refused (purchase +5)",
      await refusedPl({ source: "purchase", amount: 5 }, "23514", "points_ledger_sign_check"),
    );
    for (const src of ["music_upload", "music_queue", "music_skip", "music_refund"]) {
      const right = src === "music_refund" ? 1 : -1;
      check(
        `33 music source ${src} right sign accepted`,
        (await tx(plq({ source: src, amount: right }), false)) === null,
      );
      check(
        `33 music source ${src} wrong sign refused`,
        await refusedPl({ source: src, amount: -right }, "23514", "points_ledger_sign_check"),
      );
      check(
        `33 reversal of a ${src} row refused (reversal_rule)`,
        await reversalOf(
          { source: src, amount: right },
          { amount: -right },
          "23514",
          "points_ledger_reversal_rule",
        ),
      );
    }
    check(
      "33 blank ref refused",
      await refusedPl({ ref: " " }, "23514", "points_ledger_ref_check"),
    );
    check(
      "33 padded ref refused",
      await refusedPl({ ref: " x" }, "23514", "points_ledger_ref_check"),
    );
    check(
      "33 grant without reason refused",
      await refusedPl({ reason: null }, "23514", "points_ledger_reason_check"),
    );
    check(
      "33 bad actor refused",
      await refusedPl({ actor: "bob" }, "23514", "points_ledger_actor_check"),
    );
    check(
      "33 duplicate key refused (23505), also for grant",
      refused(
        await tx(async () => {
          await pl({ ref: "dup" });
          await pl({ ref: "dup" });
        }, false),
        "23505",
        "points_ledger_org_member_source_ref_key",
      ),
    );
    check(
      "33 same key for another member and in org B accepted",
      (await tx(async () => {
        await pl({ ref: "same" });
        await pl({ ref: "same", member: m2.id });
        await pl({ ref: "same", org: B.org, member: seedRows(B).members[0].id });
      }, false)) === null,
    );
    check(
      "33 cross-org member refused (23503)",
      await refusedPl({ member: seedRows(B).members[0].id }, "23503", "points_ledger_member_fkey"),
    );
    check(
      "33 unknown reversed id refused (23503)",
      await refusedPl(
        { source: "reversal", reverses: "00000000-0000-4000-8000-000000000000" },
        "23503",
        "points_ledger_reverses_fkey",
      ),
    );
    check(
      "33 reversing another org's row refused (23503)",
      refused(
        await tx(async () => {
          const g = await pl({});
          await pl({
            org: B.org,
            member: seedRows(B).members[0].id,
            source: "reversal",
            reverses: g.id,
          });
        }, false),
        "23503",
        "points_ledger_reverses_fkey",
      ),
    );
    check(
      "33 reversal of another member's row refused (reversal_rule)",
      await reversalOf({}, { member: m2.id }, "23514", "points_ledger_reversal_rule"),
    );
    check(
      "33 reversal of a purchase refused (reversal_rule)",
      await reversalOf(
        { source: "purchase" },
        { amount: 5 },
        "23514",
        "points_ledger_reversal_rule",
      ),
    );
    check(
      "33 reversal of a reversal refused (reversal_rule)",
      refused(
        await tx(async () => {
          const g = await pl({});
          const r = await pl({ source: "reversal", reverses: g.id });
          await pl({ source: "reversal", reverses: r.id, amount: -5 });
        }, false),
        "23514",
        "points_ledger_reversal_rule",
      ),
    );
    check(
      "33 partial reversal amount refused (reversal_rule)",
      await reversalOf({ amount: 20 }, { amount: -10 }, "23514", "points_ledger_reversal_rule"),
    );
    check(
      "33 second reversal of one row refused (23505)",
      refused(
        await tx(async () => {
          const g = await pl({});
          await pl({ source: "reversal", reverses: g.id });
          await pl({ source: "reversal", reverses: g.id });
        }, false),
        "23505",
        "points_ledger_org_reverses_key",
      ),
    );
    check(
      "33 earn month: UTC+7 edges, reversal copies, supplied month overwritten",
      await (async () => {
        let ok = false;
        const r = await tx(async () => {
          const e1 = await pl({ createdAt: "2026-11-30T17:30:00Z", earnMonth: "1999-09-01" });
          const e2 = await pl({ createdAt: "2026-12-31T16:59:59Z" });
          const g = await pl({ createdAt: "2026-11-10T05:00:00Z" });
          const rv = await pl({
            source: "reversal",
            reverses: g.id,
            createdAt: "2026-12-05T05:00:00Z",
          });
          ok =
            e1.m === "2026-12-01" &&
            e2.m === "2026-12-01" &&
            g.m === "2026-11-01" &&
            rv.m === "2026-11-01";
        }, false);
        return r === null && ok;
      })(),
    );
    check(
      "33 update, delete and truncate refused (55000 points_ledger_append_only)",
      refused(
        await tx(async () => {
          await pl({});
          await c.query(`update points_ledger set reason = 'x'`);
        }, false),
        "55000",
        "points_ledger_append_only",
      ) &&
        refused(
          await tx(async () => {
            await pl({});
            await c.query(`delete from points_ledger`);
          }, false),
          "55000",
          "points_ledger_append_only",
        ) &&
        refused(
          // wardrobe_unlocks (SIM-175) and lottery_tickets (SIM-214) reference the ledger, so they are named too or
          // Postgres refuses first (0A000).
          await tx(q(`truncate points_ledger, wardrobe_unlocks, lottery_tickets`), false),
          "55000",
          "points_ledger_append_only",
        ),
    );

    const ps = (/** @type {string} */ col, /** @type {string} */ val) =>
      q(`insert into points_settings (org_id, ${col}) values ($1, ${val})`, [A.org]);
    check(
      "33 points_settings insert (org_id) takes the defaults",
      (await tx(async () => {
        await c.query(`insert into points_settings (org_id) values ($1)`, [A.org]);
        const r = (await c.query(`select * from points_settings where org_id = $1`, [A.org]))
          .rows[0];
        if (
          r.enabled !== false ||
          r.checkin_cutoff_minutes !== 540 ||
          r.kudos_points !== 5 ||
          r.kudos_weekly_budget !== 3 ||
          r.kudos_pair_limit !== 2 ||
          r.manager_grant_cap !== 50 ||
          r.manager_monthly_budget !== 300 ||
          r.admin_grant_cap !== 500 ||
          r.checkin_early_on !== true ||
          r.checkin_early_points !== 5 ||
          r.checkin_on !== false ||
          r.checkin_points !== 2 ||
          r.music_upload_price !== 1 ||
          r.music_queue_price !== 1 ||
          r.music_skip_price !== 2 ||
          r.event_ranking_on !== false
        ) {
          throw new Error("defaults differ");
        }
      }, false)) === null,
    );
    for (const [label, cols, vals, con] of [
      ["points 0", "kudos_points", "0", "points_settings_points_check"],
      ["points 1001", "checkin_early_points", "1001", "points_settings_points_check"],
      ["checkin points 0", "checkin_points", "0", "points_settings_checkin_points_check"],
      ["checkin points 1001", "checkin_points", "1001", "points_settings_checkin_points_check"],
      ["music upload price -1", "music_upload_price", "-1", "points_settings_music_prices_check"],
      [
        "music upload price 1001",
        "music_upload_price",
        "1001",
        "points_settings_music_prices_check",
      ],
      ["music queue price -1", "music_queue_price", "-1", "points_settings_music_prices_check"],
      ["music queue price 1001", "music_queue_price", "1001", "points_settings_music_prices_check"],
      ["music skip price -1", "music_skip_price", "-1", "points_settings_music_prices_check"],
      ["music skip price 1001", "music_skip_price", "1001", "points_settings_music_prices_check"],
      ["cutoff 545", "checkin_cutoff_minutes", "545", "points_settings_cutoff_check"],
      ["cutoff 1440", "checkin_cutoff_minutes", "1440", "points_settings_cutoff_check"],
      ["pair limit 0", "kudos_pair_limit", "0", "points_settings_kudos_check"],
      ["weekly budget -1", "kudos_weekly_budget", "-1", "points_settings_kudos_check"],
      ["manager budget -1", "manager_monthly_budget", "-1", "points_settings_manager_budget_check"],
      ["manager cap 0", "manager_grant_cap", "0", "points_settings_caps_check"],
      ["admin cap 0", "admin_grant_cap", "0", "points_settings_caps_check"],
    ]) {
      check(
        `33 points_settings ${label} refused`,
        refused(await tx(ps(cols, vals), false), "23514", con),
      );
    }
    // SIM-213 (D209): the limit settings have no fixed maximum, only the integer ceiling
    for (const [col, v] of [
      ["kudos_pair_limit", "50"],
      ["kudos_weekly_budget", "200"],
      ["admin_grant_cap", "5000"],
      ["manager_grant_cap", "2000"],
      ["manager_monthly_budget", "2147483647"],
    ]) {
      check(`33 points_settings ${col} ${v} accepted`, (await tx(ps(col, v), false)) === null);
    }
    check(
      "33 points_settings kudos_pair_limit 2147483648 refused (22003)",
      refused(await tx(ps("kudos_pair_limit", "2147483648"), false), "22003"),
    );
    for (const col of ["music_upload_price", "music_queue_price", "music_skip_price"]) {
      for (const v of ["0", "1000"]) {
        check(`33 points_settings ${col} ${v} accepted`, (await tx(ps(col, v), false)) === null);
      }
    }
    check(
      "33 second points_settings row for an org refused (23505)",
      refused(
        await tx(async () => {
          await c.query(`insert into points_settings (org_id) values ($1)`, [A.org]);
          await c.query(`insert into points_settings (org_id) values ($1)`, [A.org]);
        }, false),
        "23505",
        "points_settings_pkey",
      ),
    );
  }

  // 34 points notifications and budget index (SIM-146)
  check(
    "34 points_granted and points_reversed with entity type points accepted",
    (await tx(async () => {
      await ntfIns("points_granted", "points", '{"amount":20}')();
      await ntfIns("points_reversed", "points", '{"amount":20}')();
    }, false)) === null,
  );
  check(
    "34 every previous kind and entity type still accepted",
    (await tx(async () => {
      for (const k of [
        "seat_request_approved",
        "seat_request_rejected",
        "seat_assigned",
        "seat_released",
        "device_transfer_waiting",
        "device_return_confirmed",
        "device_extension_approved",
        "device_extension_rejected",
        "work_seat_request",
        "work_device_return",
        "work_device_extension",
        "device_import_assigned",
        "chat_mention",
      ]) {
        await ntfIns(k)();
      }
      for (const t of ["seat", "seat_request", "device", "device_handoff", "room"]) {
        await ntfIns("seat_assigned", t)();
      }
    }, false)) === null,
  );
  check(
    "34 unknown kind and entity type refused (23514 with the constraint names)",
    refused(
      await tx(ntfIns("points_granted_other", "points")),
      "23514",
      "notifications_kind_check",
    ) &&
      refused(
        await tx(ntfIns("points_granted", "points_x")),
        "23514",
        "notifications_entity_type_check",
      ),
  );
  check(
    "34 points_ledger_org_actor_month_idx exists",
    (await rows(`select 1 from pg_indexes where indexname = 'points_ledger_org_actor_month_idx'`))
      .length === 1,
  );

  // 35 missions (SIM-168)
  {
    const tables = await rows(
      `select relname from pg_class where relkind = 'r' and relname in ('missions', 'mission_claims')`,
    );
    check("35 missions and mission_claims exist", tables.length === 2);
    const wantCons = [
      "missions_pkey",
      "missions_org_id_key",
      "missions_created_by_fkey",
      "missions_title_check",
      "missions_description_check",
      "missions_link_check",
      "missions_reward_check",
      "missions_max_claimants_check",
      "missions_status_check",
      "missions_closed_check",
      "mission_claims_pkey",
      "mission_claims_org_id_key",
      "mission_claims_org_mission_member_key",
      "mission_claims_mission_fkey",
      "mission_claims_member_fkey",
      "mission_claims_decided_by_fkey",
      "mission_claims_status_check",
      "mission_claims_note_check",
      "mission_claims_decided_check",
    ];
    const haveCons = await rows(`select conname from pg_constraint where conname = any($1)`, [
      wantCons,
    ]);
    check("35 all 19 mission constraints exist", haveCons.length === wantCons.length);
    const wantIdx = [
      "missions_org_open_idx",
      "missions_org_created_by_idx",
      "mission_claims_org_member_idx",
      "mission_claims_org_mission_pending_idx",
    ];
    const haveIdx = await rows(`select 1 from pg_indexes where indexname = any($1)`, [wantIdx]);
    check("35 all 4 mission indexes exist", haveIdx.length === wantIdx.length);
    const bMember = seedRows(B).members[0].id;
    const msIns = (/** @type {string} */ title, /** @type {string} */ creator) =>
      c.query(
        `insert into missions (org_id, title, reward_points, created_by) values ($1, $2, 5, $3) returning id`,
        [A.org, title, creator],
      );
    check(
      "35 empty title refused (missions_title_check)",
      refused(await tx(() => msIns("", m1.id), false), "23514", "missions_title_check"),
    );
    check(
      "35 duplicate claim refused (23505 mission_claims_org_mission_member_key)",
      refused(
        await tx(async () => {
          const ms = await msIns("Survey", m1.id);
          const claim = () =>
            c.query(
              `insert into mission_claims (org_id, mission_id, member_id) values ($1, $2, $3)`,
              [A.org, ms.rows[0].id, m1.id],
            );
          await claim();
          await claim();
        }, false),
        "23505",
        "mission_claims_org_mission_member_key",
      ),
    );
    check(
      "35 other org member as created_by refused (23503 missions_created_by_fkey)",
      refused(await tx(() => msIns("Survey", bMember), false), "23503", "missions_created_by_fkey"),
    );
  }

  // 36 announcements (SIM-179)
  {
    const annIns = (
      /** @type {{ org?: string, req?: string, title?: string, label?: string | null, body?: string }} */ o = {},
    ) =>
      q(
        `insert into announcements (org_id, request_id, title, version_label, body, published_by)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          o.org ?? A.org,
          o.req ?? randomUUID(),
          o.title ?? "Title",
          o.label === undefined ? null : o.label,
          o.body ?? "Body",
          randomUUID(),
        ],
      );
    check(
      "36 both tables exist",
      (
        await rows(
          `select 1 from pg_tables where tablename in ('announcements', 'announcement_dismissals')`,
        )
      ).length === 2,
    );
    check(
      "36 named constraints exist",
      (
        await rows(
          `select 1 from pg_constraint where conname in ('announcements_pkey', 'announcements_org_id_key',
             'announcements_org_request_key', 'announcements_title_check', 'announcements_version_label_check',
             'announcements_body_check', 'announcements_withdrawn_check', 'announcement_dismissals_pkey',
             'announcement_dismissals_announcement_fkey')`,
        )
      ).length === 9,
    );
    check(
      "36 index and both triggers exist",
      (await rows(`select 1 from pg_indexes where indexname = 'announcements_org_published_idx'`))
        .length === 1 &&
        (
          await rows(
            `select 1 from pg_trigger where tgname in ('announcements_append_only_trg', 'announcements_no_truncate_trg')`,
          )
        ).length === 2,
    );
    check(
      "36 valid insert accepted, optional label null",
      (await tx(annIns({ label: "v1.2" }), false)) === null &&
        (await tx(annIns({ label: null }), false)) === null,
    );
    check(
      "36 empty, 81-character and untrimmed title refused (23514 announcements_title_check)",
      refused(await tx(annIns({ title: "" })), "23514", "announcements_title_check") &&
        refused(
          await tx(annIns({ title: "x".repeat(81) })),
          "23514",
          "announcements_title_check",
        ) &&
        refused(await tx(annIns({ title: " x" })), "23514", "announcements_title_check"),
    );
    check(
      "36 empty and 21-character version label refused (23514 announcements_version_label_check)",
      refused(await tx(annIns({ label: "" })), "23514", "announcements_version_label_check") &&
        refused(
          await tx(annIns({ label: "x".repeat(21) })),
          "23514",
          "announcements_version_label_check",
        ),
    );
    check(
      "36 empty and 2001-character body refused (23514 announcements_body_check)",
      refused(await tx(annIns({ body: "" })), "23514", "announcements_body_check") &&
        refused(await tx(annIns({ body: "x".repeat(2001) })), "23514", "announcements_body_check"),
    );
    check(
      "36 duplicate (org, request id) refused (23505 announcements_org_request_key)",
      refused(
        await tx(async () => {
          const req = randomUUID();
          await annIns({ req })();
          await annIns({ req })();
        }),
        "23505",
        "announcements_org_request_key",
      ),
    );
    check(
      "36 half-set withdrawn pair refused (23514 announcements_withdrawn_check)",
      refused(
        await tx(
          q(
            `insert into announcements (org_id, request_id, title, body, published_by, withdrawn_by)
             values ($1, $2, 't', 'b', $3, $3)`,
            [A.org, randomUUID(), randomUUID()],
          ),
        ),
        "23514",
        "announcements_withdrawn_check",
      ),
    );
    check(
      "36 delete and truncate (with its dismissals table, the FK needs both) refused (55000 announcements_append_only)",
      refused(
        await tx(async () => {
          await annIns()();
          await c.query(`delete from announcements`);
        }),
        "55000",
        "announcements_append_only",
      ) &&
        refused(
          await tx(q(`truncate announcements, announcement_dismissals`)),
          "55000",
          "announcements_append_only",
        ),
    );
    check(
      "36 withdraw update allowed once; a second withdraw and a text update refused (55000)",
      (await tx(async () => {
        await annIns()();
        await c.query(
          `update announcements set withdrawn_by = $1, withdrawn_at = now() where title = 'Title' and org_id = $2`,
          [randomUUID(), A.org],
        );
      }, false)) === null &&
        refused(
          await tx(async () => {
            await annIns()();
            const w = `update announcements set withdrawn_by = gen_random_uuid(), withdrawn_at = now() where org_id = $1`;
            await c.query(w, [A.org]);
            await c.query(w, [A.org]);
          }),
          "55000",
          "announcements_append_only",
        ) &&
        refused(
          await tx(async () => {
            await annIns()();
            await c.query(`update announcements set title = 'other' where org_id = $1`, [A.org]);
          }),
          "55000",
          "announcements_append_only",
        ),
    );
    check(
      "36 dismissal of another org's announcement refused (23503); duplicate refused (23505)",
      refused(
        await tx(async () => {
          const req = randomUUID();
          await annIns({ req })();
          const id = (await c.query(`select id from announcements where request_id = $1`, [req]))
            .rows[0].id;
          await c.query(
            `insert into announcement_dismissals (org_id, announcement_id, sub) values ($1, $2, $3)`,
            [B.org, id, randomUUID()],
          );
        }),
        "23503",
        "announcement_dismissals_announcement_fkey",
      ) &&
        refused(
          await tx(async () => {
            const req = randomUUID();
            const sub = randomUUID();
            await annIns({ req })();
            const id = (await c.query(`select id from announcements where request_id = $1`, [req]))
              .rows[0].id;
            const d = `insert into announcement_dismissals (org_id, announcement_id, sub) values ($1, $2, $3)`;
            await c.query(d, [A.org, id, sub]);
            await c.query(d, [A.org, id, sub]);
          }),
          "23505",
          "announcement_dismissals_pkey",
        ),
    );
  }

  // 37 mission claim notifications (SIM-188)
  check(
    "37 mission_claim_approved and mission_claim_rejected with entity type points accepted",
    (await tx(async () => {
      await ntfIns("mission_claim_approved", "points", '{"mission":"Survey","amount":10}')();
      await ntfIns("mission_claim_rejected", "points", '{"mission":"Survey","excerpt":"No"}')();
    }, false)) === null,
  );
  check(
    "37 every previous kind (including points_granted, points_reversed) and entity type (including points) still accepted",
    (await tx(async () => {
      for (const k of [
        "seat_request_approved",
        "seat_request_rejected",
        "seat_assigned",
        "seat_released",
        "device_transfer_waiting",
        "device_return_confirmed",
        "device_extension_approved",
        "device_extension_rejected",
        "work_seat_request",
        "work_device_return",
        "work_device_extension",
        "device_import_assigned",
        "chat_mention",
        "points_granted",
        "points_reversed",
      ]) {
        await ntfIns(k)();
      }
      for (const t of ["seat", "seat_request", "device", "device_handoff", "room", "points"]) {
        await ntfIns("seat_assigned", t)();
      }
    }, false)) === null,
  );
  check(
    "37 unknown kind refused (23514 notifications_kind_check)",
    refused(await tx(ntfIns("mission_claim_other", "points")), "23514", "notifications_kind_check"),
  );

  // 38 kudos (SIM-171)
  {
    const kd = (/** @type {Record<string, unknown>} */ o = {}) => {
      const v = {
        id: randomUUID(),
        from: m1.id,
        to: m2.id,
        reason: "Thanks",
        points: 5,
        createdAt: "2026-12-09T10:00:00Z",
        week: "2026-12-07",
        ...o,
      };
      return q(
        `insert into kudos (org_id, id, from_member_id, to_member_id, reason, points, week, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [A.org, v.id, v.from, v.to, v.reason, v.points, v.week, v.createdAt],
      );
    };
    const wantKudosConstraints = [
      "kudos_pkey",
      "kudos_from_member_fkey",
      "kudos_to_member_fkey",
      "kudos_not_self_check",
      "kudos_reason_check",
      "kudos_points_check",
      "kudos_week_check",
    ];
    check(
      "38 table, named constraints, indexes and triggers exist",
      (await rows(`select 1 from pg_class where relname = 'kudos' and relkind = 'r'`)).length ===
        1 &&
        (await rows(`select 1 from pg_constraint where conname = any($1)`, [wantKudosConstraints]))
          .length === wantKudosConstraints.length &&
        (
          await rows(
            `select 1 from pg_indexes where indexname in ('kudos_org_from_week_idx',
               'kudos_org_pair_created_idx', 'kudos_org_from_created_idx')`,
          )
        ).length === 3 &&
        (
          await rows(
            `select tgname as n from pg_trigger where tgrelid = 'kudos'::regclass and not tgisinternal order by 1`,
          )
        )
          .map((r) => r.n)
          .join() === "kudos_no_change_trg,kudos_no_truncate_trg",
    );
    check("38 a valid kudos row is accepted", (await tx(kd(), false)) === null);
    check(
      "38 from = to refused (23514 kudos_not_self_check)",
      refused(await tx(kd({ to: m1.id })), "23514", "kudos_not_self_check"),
    );
    check(
      "38 week must be the UTC+7 ISO Monday of created_at (23514 kudos_week_check)",
      refused(await tx(kd({ week: "2026-12-08" })), "23514", "kudos_week_check") &&
        // Sunday 2026-12-13 17:00Z is Monday 00:00 UTC+7: the new week
        refused(
          await tx(kd({ createdAt: "2026-12-13T17:00:00Z", week: "2026-12-07" })),
          "23514",
          "kudos_week_check",
        ) &&
        (await tx(kd({ createdAt: "2026-12-13T17:00:00Z", week: "2026-12-14" }), false)) === null &&
        (await tx(kd({ createdAt: "2026-12-13T16:59:59Z", week: "2026-12-07" }), false)) === null,
    );
    check(
      "38 reason and points checks refuse bad values (23514)",
      refused(await tx(kd({ reason: "" })), "23514", "kudos_reason_check") &&
        refused(await tx(kd({ reason: " x" })), "23514", "kudos_reason_check") &&
        refused(await tx(kd({ reason: "x".repeat(201) })), "23514", "kudos_reason_check") &&
        refused(await tx(kd({ points: 0 })), "23514", "kudos_points_check") &&
        refused(await tx(kd({ points: 1001 })), "23514", "kudos_points_check"),
    );
    check(
      "38 duplicate (org, id) refused (23505); a member of another org refused (23503)",
      refused(
        await tx(async () => {
          const id = randomUUID();
          await kd({ id })();
          await kd({ id })();
        }),
        "23505",
        "kudos_pkey",
      ) &&
        refused(
          await tx(
            q(
              `insert into kudos (org_id, id, from_member_id, to_member_id, reason, points, week, created_at)
               values ($1, gen_random_uuid(), $2, $3, 'x', 5, '2026-12-07', '2026-12-09T10:00:00Z')`,
              [B.org, m1.id, m2.id],
            ),
          ),
          "23503",
          "kudos_from_member_fkey",
        ),
    );
    check(
      "38 update, delete and truncate refused (55000 kudos_append_only)",
      refused(
        await tx(async () => {
          await kd()();
          await c.query(`update kudos set reason = 'y'`);
        }, false),
        "55000",
        "kudos_append_only",
      ) &&
        refused(
          await tx(async () => {
            await kd()();
            await c.query(`delete from kudos`);
          }, false),
          "55000",
          "kudos_append_only",
        ) &&
        refused(await tx(q(`truncate kudos`), false), "55000", "kudos_append_only"),
    );
    check(
      "38 kudos_received with entity type points accepted; every previous kind still accepted; unknown refused",
      (await tx(async () => {
        await ntfIns("kudos_received", "points", '{"amount":5,"sender":"Lan"}')();
        for (const k of [
          "seat_request_approved",
          "seat_request_rejected",
          "seat_assigned",
          "seat_released",
          "device_transfer_waiting",
          "device_return_confirmed",
          "device_extension_approved",
          "device_extension_rejected",
          "work_seat_request",
          "work_device_return",
          "work_device_extension",
          "device_import_assigned",
          "chat_mention",
          "points_granted",
          "points_reversed",
          "mission_claim_approved",
          "mission_claim_rejected",
        ]) {
          await ntfIns(k)();
        }
      }, false)) === null &&
        refused(await tx(ntfIns("kudos_other", "points")), "23514", "notifications_kind_check"),
    );
  }

  // 39 wardrobe shop (SIM-175)
  {
    const bMember = seedRows(B).members[0].id;
    const itemIns = (/** @type {string} */ org, /** @type {unknown} */ price) =>
      c
        .query(
          `insert into wardrobe_items (org_id, slot, builtin_key, name, sort, price)
           values ($1, 'face', $2, 'Shop item', 0, $3) returning id`,
          [org, `shop-${Math.random().toString(36).slice(2, 10)}`, price],
        )
        .then((r) => /** @type {string} */ (r.rows[0].id));
    const ledgerIns = (/** @type {string} */ org, /** @type {string} */ member) =>
      c
        .query(
          `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
           values ($1, $2, -5, 'purchase', $3, 'system', '2000-01-01') returning id`,
          [org, member, `r-${Math.random()}`],
        )
        .then((r) => /** @type {string} */ (r.rows[0].id));
    const unlockIns = (
      /** @type {string} */ org,
      /** @type {string} */ member,
      /** @type {string} */ item,
      /** @type {string} */ ledger,
    ) =>
      c.query(
        `insert into wardrobe_unlocks (org_id, member_id, item_id, ledger_id) values ($1, $2, $3, $4)`,
        [org, member, item, ledger],
      );
    check(
      "39 price is integer, nullable, no default",
      JSON.stringify(
        await rows(
          `select data_type, is_nullable, column_default from information_schema.columns
           where table_name = 'wardrobe_items' and column_name = 'price'`,
        ),
      ) === JSON.stringify([{ data_type: "integer", is_nullable: "YES", column_default: null }]),
    );
    check(
      "39 price 1, 10000 and null accepted",
      (await tx(async () => {
        await itemIns(A.org, 1);
        await itemIns(A.org, 10000);
        await itemIns(A.org, null);
      }, false)) === null,
    );
    for (const bad of [0, 10001, -1]) {
      check(
        `39 price ${bad} refused (23514 wardrobe_items_price_check)`,
        refused(
          await tx(async () => void (await itemIns(A.org, bad)), false),
          "23514",
          "wardrobe_items_price_check",
        ),
      );
    }
    check(
      "39 old-image insert without price leaves price null",
      (await tx(async () => {
        const r = await c.query(
          `insert into wardrobe_items (org_id, slot, builtin_key, name, sort)
           values ($1, 'face', 'old-image', 'Old', 0) returning price`,
          [A.org],
        );
        if (r.rows[0].price !== null) throw new Error("price not null");
      }, false)) === null,
    );
    const wantNames = [
      "wardrobe_unlocks_pkey",
      "wardrobe_unlocks_org_id_key",
      "wardrobe_unlocks_org_member_item_key",
      "wardrobe_unlocks_org_ledger_key",
      "wardrobe_unlocks_member_fkey",
      "wardrobe_unlocks_item_fkey",
      "wardrobe_unlocks_ledger_fkey",
    ];
    check(
      "39 all seven wardrobe_unlocks constraints and the item index exist",
      JSON.stringify(
        (
          await rows(
            `select conname as n from pg_constraint where conrelid = 'wardrobe_unlocks'::regclass`,
          )
        )
          .map((r) => r.n)
          .sort(),
      ) === JSON.stringify([...wantNames].sort()) &&
        (await rows(`select 1 from pg_indexes where indexname = 'wardrobe_unlocks_org_item_idx'`))
          .length === 1,
    );
    check(
      "39 unlock accepted; duplicate (org, member, item) refused (23505)",
      (await tx(async () => {
        const it = await itemIns(A.org, 5);
        await unlockIns(A.org, m1.id, it, await ledgerIns(A.org, m1.id));
      }, false)) === null &&
        refused(
          await tx(async () => {
            const it = await itemIns(A.org, 5);
            await unlockIns(A.org, m1.id, it, await ledgerIns(A.org, m1.id));
            await unlockIns(A.org, m1.id, it, await ledgerIns(A.org, m1.id));
          }, false),
          "23505",
          "wardrobe_unlocks_org_member_item_key",
        ),
    );
    check(
      "39 second unlock on the same ledger row refused (23505)",
      refused(
        await tx(async () => {
          const l = await ledgerIns(A.org, m1.id);
          await unlockIns(A.org, m1.id, await itemIns(A.org, 5), l);
          await unlockIns(A.org, m1.id, await itemIns(A.org, 5), l);
        }, false),
        "23505",
        "wardrobe_unlocks_org_ledger_key",
      ),
    );
    check(
      "39 another org's member refused (23503 member_fkey)",
      refused(
        await tx(async () => {
          await unlockIns(A.org, bMember, await itemIns(A.org, 5), await ledgerIns(A.org, m1.id));
        }, false),
        "23503",
        "wardrobe_unlocks_member_fkey",
      ),
    );
    check(
      "39 another org's item refused (23503 item_fkey)",
      refused(
        await tx(async () => {
          await unlockIns(A.org, m1.id, await itemIns(B.org, 5), await ledgerIns(A.org, m1.id));
        }, false),
        "23503",
        "wardrobe_unlocks_item_fkey",
      ),
    );
    check(
      "39 another org's ledger row refused (23503 ledger_fkey)",
      refused(
        await tx(async () => {
          await unlockIns(A.org, m1.id, await itemIns(A.org, 5), await ledgerIns(B.org, bMember));
        }, false),
        "23503",
        "wardrobe_unlocks_ledger_fkey",
      ),
    );
    check(
      "39 deleting an unlocked item refused (23503 item_fkey): kept forever",
      refused(
        await tx(async () => {
          const it = await itemIns(A.org, 5);
          await unlockIns(A.org, m1.id, it, await ledgerIns(A.org, m1.id));
          await c.query("delete from wardrobe_items where id = $1", [it]);
        }, false),
        "23503",
        "wardrobe_unlocks_item_fkey",
      ),
    );
  }

  // 40 chat images (SIM-202)
  {
    check("40 window: old rows have has_image false", win1.oldRows);
    check("40 window: text insert without new columns accepted", win1.textInsert === null);
    check(
      "40 window: image row with body '' refused by the old check (23514 chat_message_body_check)",
      refused(win1.imageEmpty, "23514", "chat_message_body_check"),
    );
    check(
      "40 window: image row with body 'x' refused (23514 chat_message_body_v2_check)",
      refused(win1.imageBody, "23514", "chat_message_body_v2_check") ||
        refused(win1.imageBody, "23514", "chat_message_body_check"),
    );
    check("40 window: v2 and request checks not validated", win1.unvalidated === 2);
    check("40 window: unsend update on the old text row accepted", win1.unsend === null);
    check(
      "40 stage 4 rows still present, has_image false",
      (
        await rows(
          `select count(*)::int as n from chat_message where org_id = $1 and not has_image`,
          [chatOrg],
        )
      )[0].n === 2,
    );
    const bodyChecks = await rows(
      `select conname, convalidated from pg_constraint
       where conrelid = 'chat_message'::regclass and conname like 'chat_message_body%'`,
    );
    check(
      "40 body check validated and named chat_message_body_check",
      bodyChecks.length === 1 &&
        bodyChecks[0].conname === "chat_message_body_check" &&
        bodyChecks[0].convalidated === true,
    );

    const bMember = seedRows(B).members[0].id;
    const roomB = seedRows(B).uid("5", 1);
    const msgIns = (
      /** @type {string} */ org,
      /** @type {string} */ room,
      /** @type {string} */ author,
      /** @type {string} */ body,
      /** @type {boolean} */ image,
      /** @type {string | null} */ request = null,
      /** @type {boolean} */ deleted = false,
    ) =>
      c
        .query(
          `insert into chat_message (org_id, room_id, author_id, body, has_image, request_id, deleted_at, deleted_by, del_seq)
           values ($1, $2, $3, $4, $5, $6, ${deleted ? "now()" : "null"}, ${deleted ? "'s'" : "null"}, ${deleted ? "nextval('chat_message_del_seq')" : "null"})
           returning id`,
          [org, room, author, body, image, request],
        )
        .then((r) => /** @type {string} */ (r.rows[0].id));
    const bytes = Buffer.alloc(8, 7);
    const sha = Buffer.alloc(32, 1);
    const imgIns = (
      /** @type {string} */ org,
      /** @type {string} */ message,
      /** @type {Record<string, unknown>} */ o = {},
    ) =>
      c.query(
        `insert into chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          org,
          message,
          o.mime ?? "image/png",
          o.width ?? 10,
          o.height ?? 10,
          o.size ?? 8,
          o.sha ?? sha,
          o.bytes ?? bytes,
        ],
      );
    const body40 = async (
      /** @type {string} */ body,
      /** @type {boolean} */ image,
      /** @type {boolean} */ deleted = false,
    ) =>
      tx(async () => void (await msgIns(A.org, roomA, m1.id, body, image, null, deleted)), false);

    check("40 body: live image row with '' accepted", (await body40("", true)) === null);
    check(
      "40 body: live image row with 'x' refused (23514 chat_message_body_check)",
      refused(await body40("x", true), "23514", "chat_message_body_check"),
    );
    check(
      "40 body: live text row with '' refused (23514 chat_message_body_check)",
      refused(await body40("", false), "23514", "chat_message_body_check"),
    );
    check("40 body: live text row with 'x' accepted", (await body40("x", false)) === null);
    check(
      "40 body: deleted row with 'x' refused (23514 chat_message_body_check)",
      refused(await body40("x", false, true), "23514", "chat_message_body_check") &&
        refused(await body40("x", true, true), "23514", "chat_message_body_check"),
    );
    check(
      "40 body: deleted row with '' accepted for both has_image values",
      (await body40("", false, true)) === null && (await body40("", true, true)) === null,
    );

    check(
      "40 catalogue: chat_image columns, FK cascade, index keys, external storage",
      JSON.stringify(
        (
          await rows(
            `select column_name as n, data_type as t, is_nullable as nl from information_schema.columns
             where table_name = 'chat_image' order by ordinal_position`,
          )
        ).map((r) => `${r.n}:${r.t}:${r.nl}`),
      ) ===
        JSON.stringify([
          "org_id:uuid:NO",
          "message_id:bigint:NO",
          "mime:text:NO",
          "width:integer:NO",
          "height:integer:NO",
          "size_bytes:integer:NO",
          "sha256:bytea:NO",
          "bytes:bytea:NO",
          "created_at:timestamp with time zone:NO",
        ]) &&
        (
          await rows(
            `select confdeltype as d from pg_constraint where conname = 'chat_image_message_fkey'
             and conrelid = 'chat_image'::regclass and confrelid = 'chat_message'::regclass`,
          )
        )[0]?.d === "c" &&
        (
          await rows(
            `select indnkeyatts as k, pg_get_indexdef(indexrelid) as def from pg_index
             where indexrelid = 'chat_image_org_created_idx'::regclass`,
          )
        ).every((r) => r.k === 2 && r.def.includes("(org_id, created_at) INCLUDE (size_bytes)")) &&
        (
          await rows(
            `select attstorage as s from pg_attribute where attrelid = 'chat_image'::regclass and attname = 'bytes'`,
          )
        )[0].s === "e",
    );

    const withImage = async (
      /** @type {(id: string) => Promise<unknown>} */ fn,
      /** @type {string} */ org = A.org,
    ) =>
      tx(async () => {
        const id = await msgIns(
          org,
          org === A.org ? roomA : roomB,
          org === A.org ? m1.id : bMember,
          "",
          true,
        );
        await fn(id);
      }, false);
    check("40 image: valid insert accepted", (await withImage((id) => imgIns(A.org, id))) === null);
    check(
      "40 second image for one message refused (23505 chat_image_pkey)",
      refused(
        await withImage(async (id) => {
          await imgIns(A.org, id);
          await imgIns(A.org, id);
        }),
        "23505",
        "chat_image_pkey",
      ),
    );
    check(
      "40 image: mime image/gif refused (23514 chat_image_mime_check)",
      refused(
        await withImage((id) => imgIns(A.org, id, { mime: "image/gif" })),
        "23514",
        "chat_image_mime_check",
      ),
    );
    check(
      "40 image: width 0 and height 2049 refused (23514 chat_image_dims_check)",
      refused(
        await withImage((id) => imgIns(A.org, id, { width: 0 })),
        "23514",
        "chat_image_dims_check",
      ) &&
        refused(
          await withImage((id) => imgIns(A.org, id, { height: 2049 })),
          "23514",
          "chat_image_dims_check",
        ),
    );
    check(
      "40 image: size 0, 1048577 and size_bytes <> octet_length refused (23514 chat_image_size_check)",
      refused(
        await withImage((id) => imgIns(A.org, id, { size: 0, bytes: Buffer.alloc(0) })),
        "23514",
        "chat_image_size_check",
      ) &&
        refused(
          await withImage((id) =>
            imgIns(A.org, id, { size: 1048577, bytes: Buffer.alloc(1048577) }),
          ),
          "23514",
          "chat_image_size_check",
        ) &&
        refused(
          await withImage((id) => imgIns(A.org, id, { size: 9 })),
          "23514",
          "chat_image_size_check",
        ),
    );
    check(
      "40 image: 31-byte sha256 refused (23514 chat_image_sha256_check)",
      refused(
        await withImage((id) => imgIns(A.org, id, { sha: Buffer.alloc(31) })),
        "23514",
        "chat_image_sha256_check",
      ),
    );
    check(
      "40 image: boundaries accepted (2048x1, 1 byte, 1048576 bytes)",
      (await withImage((id) =>
        imgIns(A.org, id, { width: 2048, height: 1, size: 1, bytes: Buffer.alloc(1) }),
      )) === null &&
        (await withImage((id) =>
          imgIns(A.org, id, { size: 1048576, bytes: Buffer.alloc(1048576), mime: "image/jpeg" }),
        )) === null,
    );
    check(
      "40 cross-org image refused (23503 chat_image_message_fkey)",
      refused(await withImage((id) => imgIns(B.org, id)), "23503", "chat_image_message_fkey"),
    );
    const REQ = randomUUID();
    const img = (
      /** @type {string} */ org,
      /** @type {string} */ room,
      /** @type {string} */ who,
      /** @type {string | null} */ req,
    ) => tx(async () => void (await msgIns(org, room, who, "", true, req)), false);
    check(
      "40 request: same (org, author, request id) twice refused (23505 chat_message_org_author_request_key)",
      refused(
        await tx(async () => {
          await msgIns(A.org, roomA, m1.id, "", true, REQ);
          await msgIns(A.org, roomA, m1.id, "", true, REQ);
        }, false),
        "23505",
        "chat_message_org_author_request_key",
      ),
    );
    check(
      "40 request: another author in the same org accepted",
      (await tx(async () => {
        await msgIns(A.org, roomA, m1.id, "", true, REQ);
        await msgIns(A.org, roomA, m2.id, "", true, REQ);
      }, false)) === null,
    );
    check(
      "40 request: another org accepted",
      (await tx(async () => {
        await msgIns(A.org, roomA, m1.id, "", true, REQ);
        await msgIns(B.org, roomB, bMember, "", true, REQ);
      }, false)) === null,
    );
    check(
      "40 request: two text rows with a null request id accepted",
      (await tx(async () => {
        await msgIns(A.org, roomA, m1.id, "a", false);
        await msgIns(A.org, roomA, m1.id, "b", false);
      }, false)) === null && (await img(A.org, roomA, m1.id, null)) === null,
    );
    check(
      "40 request: text row with a request id refused (23514 chat_message_request_check)",
      refused(
        await tx(async () => void (await msgIns(A.org, roomA, m1.id, "a", false, REQ)), false),
        "23514",
        "chat_message_request_check",
      ),
    );
    check(
      "40 request: on conflict do nothing returns 0 rows on a replay",
      (await tx(async () => {
        await msgIns(A.org, roomA, m1.id, "", true, REQ);
        const r = await c.query(
          `insert into chat_message (org_id, room_id, author_id, body, has_image, request_id)
           values ($1, $2, $3, '', true, $4)
           on conflict (org_id, author_id, request_id) where request_id is not null do nothing returning id`,
          [A.org, roomA, m1.id, REQ],
        );
        if (r.rowCount !== 0) throw new Error("replay inserted a row");
      }, false)) === null,
    );

    const imgCount = async (/** @type {string} */ room) =>
      (
        await c.query(
          `select count(*)::int as n from chat_image i join chat_message m on m.org_id = i.org_id and m.id = i.message_id where m.room_id = $1`,
          [room],
        )
      ).rows[0].n;
    check(
      "40 message delete cascades chat_image",
      (await withImage(async (id) => {
        await imgIns(A.org, id);
        await c.query(`delete from chat_message where org_id = $1 and id = $2`, [A.org, id]);
        const n = (
          await c.query(`select count(*)::int as n from chat_image where message_id = $1`, [id])
        ).rows[0].n;
        if (n !== 0) throw new Error("image survived the message delete");
      })) === null,
    );
    check(
      "40 room delete cascades chat_message and chat_image",
      (await tx(async () => {
        const room = (
          await c.query(
            `insert into rooms (org_id, code, name) values ($1, 'CHAT40B', 'Chat check') returning id`,
            [A.org],
          )
        ).rows[0].id;
        const id = await msgIns(A.org, room, m1.id, "", true);
        await imgIns(A.org, id);
        await c.query(`delete from rooms where org_id = $1 and id = $2`, [A.org, room]);
        const n = (
          await c.query(
            `select (select count(*) from chat_message where room_id = $1)::int
                  + (select count(*) from chat_image where message_id = $2)::int as n`,
            [room, id],
          )
        ).rows[0].n;
        if (n !== 0 || (await imgCount(room)) !== 0) throw new Error("rows survived");
      }, false)) === null,
    );
    check(
      "40 image delete leaves the message",
      (await withImage(async (id) => {
        await imgIns(A.org, id);
        await c.query(`delete from chat_image where org_id = $1 and message_id = $2`, [A.org, id]);
        const n = (await c.query(`select count(*)::int as n from chat_message where id = $1`, [id]))
          .rows[0].n;
        if (n !== 1) throw new Error("message gone");
      })) === null,
    );
  }

  // 41 org ai settings (SIM-119.1)
  {
    const cols = Object.fromEntries(
      (
        await rows(
          `select column_name as n, data_type as t, is_nullable as nl, column_default as d
           from information_schema.columns where table_name = 'org_ai_settings'`,
        )
      ).map((r) => [r.n, `${r.t}:${r.nl}`]),
    );
    check(
      "41 org_ai_settings columns and types",
      JSON.stringify(Object.entries(cols).sort(([a], [b]) => (a < b ? -1 : 1))) ===
        JSON.stringify(
          Object.entries({
            org_id: "uuid:NO",
            provider: "text:NO",
            model: "text:NO",
            key_ciphertext: "bytea:NO",
            key_iv: "bytea:NO",
            key_version: "text:NO",
            key_last4: "text:NO",
            updated_by: "uuid:NO",
            updated_at: "timestamp with time zone:NO",
          }).sort(([a], [b]) => (a < b ? -1 : 1)),
        ),
    );
    const aiIns = (
      /** @type {Record<string, unknown>} */ o = {},
      /** @type {string} */ org = A.org,
    ) => {
      const v = {
        provider: "anthropic",
        model: "claude-sonnet-4-5",
        key_ciphertext: Buffer.alloc(40, 1),
        key_iv: Buffer.alloc(12, 2),
        key_version: "v1",
        key_last4: "abcd",
        updated_by: m1.id,
        ...o,
      };
      return c.query(
        `insert into org_ai_settings
           (org_id, provider, model, key_ciphertext, key_iv, key_version, key_last4, updated_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          org,
          v.provider,
          v.model,
          v.key_ciphertext,
          v.key_iv,
          v.key_version,
          v.key_last4,
          v.updated_by,
        ],
      );
    };
    check(
      "41 valid insert accepted",
      (await tx(async () => {
        await aiIns();
      }, false)) === null,
    );
    check(
      "41 duplicate org_id refused (23505)",
      refused(
        await tx(async () => {
          await aiIns();
          await aiIns();
        }, false),
        "23505",
        "org_ai_settings_pkey",
      ),
    );
    /** @type {[string, Record<string, unknown>, string][]} */
    const bad = [
      ["bad provider", { provider: "openai" }, "org_ai_settings_provider_check"],
      ["blank model", { model: "" }, "org_ai_settings_model_check"],
      ["padded model", { model: " m" }, "org_ai_settings_model_check"],
      ["101-char model", { model: "m".repeat(101) }, "org_ai_settings_model_check"],
      ["11-byte iv", { key_iv: Buffer.alloc(11) }, "org_ai_settings_iv_check"],
      ["13-byte iv", { key_iv: Buffer.alloc(13) }, "org_ai_settings_iv_check"],
      [
        "16-byte ciphertext",
        { key_ciphertext: Buffer.alloc(16) },
        "org_ai_settings_ciphertext_check",
      ],
      ["version with space", { key_version: "a b" }, "org_ai_settings_key_version_check"],
      ["33-char version", { key_version: "a".repeat(33) }, "org_ai_settings_key_version_check"],
      ["empty version", { key_version: "" }, "org_ai_settings_key_version_check"],
      ["3-char last4", { key_last4: "abc" }, "org_ai_settings_last4_check"],
      ["5-char last4", { key_last4: "abcde" }, "org_ai_settings_last4_check"],
    ];
    for (const [label, o, name] of bad) {
      check(
        `41 ${label} refused (23514 ${name})`,
        refused(
          await tx(async () => {
            await aiIns(o);
          }, false),
          "23514",
          name,
        ),
      );
    }
    for (const col of [
      "provider",
      "model",
      "key_ciphertext",
      "key_iv",
      "key_version",
      "key_last4",
      "updated_by",
    ]) {
      check(
        `41 null ${col} refused (23502)`,
        refused(
          await tx(async () => {
            await aiIns({ [col]: null });
          }, false),
          "23502",
          undefined,
        ),
      );
    }
    const wantAi = [
      "org_ai_settings_pkey",
      "org_ai_settings_provider_check",
      "org_ai_settings_model_check",
      "org_ai_settings_iv_check",
      "org_ai_settings_ciphertext_check",
      "org_ai_settings_key_version_check",
      "org_ai_settings_last4_check",
    ];
    check(
      "41 the seven org_ai_settings constraint names are exact",
      JSON.stringify(
        (
          await rows(
            `select conname as n from pg_constraint where conrelid = 'org_ai_settings'::regclass`,
          )
        )
          .map((r) => r.n)
          .sort(),
      ) === JSON.stringify([...wantAi].sort()),
    );
  }

  // 42 ai layout runs and leases (SIM-119.4)
  {
    const colsOf = async (/** @type {string} */ t) =>
      JSON.stringify(
        (
          await rows(
            `select column_name as n, data_type as t, is_nullable as nl
             from information_schema.columns where table_name = $1 order by column_name`,
            [t],
          )
        ).map((r) => `${r.n}:${r.t}:${r.nl}`),
      );
    const wantCols = (/** @type {Record<string, string>} */ o) =>
      JSON.stringify(
        Object.entries(o)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([n, t]) => `${n}:${t}`),
      );
    check(
      "42 ai_layout_runs columns and types",
      (await colsOf("ai_layout_runs")) ===
        wantCols({
          org_id: "uuid:NO",
          id: "uuid:NO",
          room_id: "uuid:NO",
          actor_sub: "uuid:NO",
          step: "text:NO",
          prompt: "text:NO",
          provider: "text:NO",
          model: "text:NO",
          outcome: "text:NO",
          reason: "text:YES",
          summary: "text:YES",
          created_at: "timestamp with time zone:NO",
          image_sha256: "bytea:YES",
          image_width: "integer:YES",
          image_height: "integer:YES",
        }),
    );
    check(
      "42 ai_layout_leases columns and types",
      (await colsOf("ai_layout_leases")) ===
        wantCols({
          org_id: "uuid:NO",
          room_id: "uuid:NO",
          lease_id: "uuid:NO",
          actor_sub: "uuid:NO",
          started_at: "timestamp with time zone:NO",
          expires_at: "timestamp with time zone:NO",
        }),
    );
    const roomId = "00000000-0000-4000-8000-000000000042";
    const runIns = (/** @type {Record<string, unknown>} */ o = {}) => {
      const v = {
        id: null,
        room_id: roomId,
        actor_sub: m1.id,
        step: "size",
        prompt: "A meeting room for twelve",
        provider: "anthropic",
        model: "claude-sonnet-4-5",
        outcome: "ok",
        reason: null,
        summary: null,
        image_sha256: null,
        image_width: null,
        image_height: null,
        ...o,
      };
      return c.query(
        `insert into ai_layout_runs
           (org_id, id, room_id, actor_sub, step, prompt, provider, model, outcome, reason, summary,
            image_sha256, image_width, image_height)
         values ($1, coalesce($2::uuid, gen_random_uuid()), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          A.org,
          v.id,
          v.room_id,
          v.actor_sub,
          v.step,
          v.prompt,
          v.provider,
          v.model,
          v.outcome,
          v.reason,
          v.summary,
          v.image_sha256,
          v.image_width,
          v.image_height,
        ],
      );
    };
    const sha32 = Buffer.alloc(32, 7);
    check(
      "42 valid runs accepted for each outcome",
      (await tx(async () => {
        await runIns();
        await runIns({ outcome: "prompt_invalid", reason: "not a room" });
        await runIns({ outcome: "provider_error", reason: "ai_quota" });
        await runIns({ outcome: "bad_output", reason: "field:w" });
        await runIns({ step: "layout", summary: "Desks in rows" });
        await runIns({ prompt: "phòng họp ".repeat(200) });
        await runIns({ image_sha256: sha32, image_width: 400, image_height: 300 });
        await runIns({ image_sha256: sha32, image_width: 1, image_height: 2048 });
      }, false)) === null,
    );
    check(
      "42 duplicate (org_id, id) refused (23505)",
      refused(
        await tx(async () => {
          const id = "00000000-0000-4000-8000-0000000000a1";
          await runIns({ id });
          await runIns({ id });
        }, false),
        "23505",
        "ai_layout_runs_pkey",
      ),
    );
    /** @type {[string, Record<string, unknown>, string][]} */
    const badRun = [
      ["bad step", { step: "plan" }, "ai_layout_runs_step_check"],
      ["empty prompt", { prompt: "" }, "ai_layout_runs_prompt_check"],
      ["2001-char prompt", { prompt: "x".repeat(2001) }, "ai_layout_runs_prompt_check"],
      ["bad provider", { provider: "openai" }, "ai_layout_runs_provider_check"],
      ["padded model", { model: " m" }, "ai_layout_runs_model_check"],
      ["bad outcome", { outcome: "maybe" }, "ai_layout_runs_outcome_check"],
      ["padded reason", { outcome: "bad_output", reason: " x" }, "ai_layout_runs_reason_check"],
      [
        "201-char reason",
        { outcome: "bad_output", reason: "x".repeat(201) },
        "ai_layout_runs_reason_check",
      ],
      ["empty summary", { summary: "" }, "ai_layout_runs_summary_check"],
      ["201-char summary", { summary: "x".repeat(201) }, "ai_layout_runs_summary_check"],
      [
        "provider_error without reason",
        { outcome: "provider_error" },
        "ai_layout_runs_refusal_check",
      ],
      [
        "prompt_invalid on layout",
        { step: "layout", outcome: "prompt_invalid", reason: "x" },
        "ai_layout_runs_prompt_invalid_check",
      ],
      ["layout ok without summary", { step: "layout" }, "ai_layout_runs_layout_summary_check"],
      ["image: only sha set", { image_sha256: sha32 }, "ai_layout_runs_image_check"],
      ["image: only width set", { image_width: 400 }, "ai_layout_runs_image_check"],
      [
        "image: sha and width without height",
        { image_sha256: sha32, image_width: 400 },
        "ai_layout_runs_image_check",
      ],
      [
        "image: 31-byte sha",
        { image_sha256: Buffer.alloc(31, 7), image_width: 400, image_height: 300 },
        "ai_layout_runs_image_check",
      ],
      [
        "image: width 0",
        { image_sha256: sha32, image_width: 0, image_height: 300 },
        "ai_layout_runs_image_check",
      ],
      [
        "image: height 2049",
        { image_sha256: sha32, image_width: 400, image_height: 2049 },
        "ai_layout_runs_image_check",
      ],
    ];
    for (const [label, o, name] of badRun) {
      check(
        `42 ${label} refused (23514 ${name})`,
        refused(
          await tx(async () => {
            await runIns(o);
          }, false),
          "23514",
          name,
        ),
      );
    }
    for (const col of ["room_id", "actor_sub", "step", "prompt", "provider", "model", "outcome"]) {
      check(
        `42 null ${col} refused (23502)`,
        refused(
          await tx(async () => {
            await runIns({ [col]: null });
          }, false),
          "23502",
          undefined,
        ),
      );
    }
    const leaseIns = () =>
      c.query(
        `insert into ai_layout_leases (org_id, room_id, lease_id, actor_sub, expires_at)
         values ($1, $2, gen_random_uuid(), $3, now() + interval '90 seconds')`,
        [A.org, roomId, m1.id],
      );
    check(
      "42 duplicate lease (org_id, room_id) refused (23505)",
      refused(
        await tx(async () => {
          await leaseIns();
          await leaseIns();
        }, false),
        "23505",
        "ai_layout_leases_pkey",
      ),
    );
    check(
      "42 lease with expires_at = started_at refused (23514)",
      refused(
        await tx(async () => {
          await c.query(
            `insert into ai_layout_leases (org_id, room_id, lease_id, actor_sub, started_at, expires_at)
             values ($1, $2, gen_random_uuid(), $3, now(), now())`,
            [A.org, roomId, m1.id],
          );
        }, false),
        "23514",
        "ai_layout_leases_expiry_check",
      ),
    );
    // the exact acquire statement of src/server/layout-ai/lease.ts
    const acquire = `insert into ai_layout_leases (org_id, room_id, lease_id, actor_sub, started_at, expires_at)
       select o.org_id, $2::uuid, $3::uuid, $4::uuid, now(), now() + make_interval(secs => $5::int)
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id, room_id) do update set lease_id = excluded.lease_id,
         actor_sub = excluded.actor_sub, started_at = excluded.started_at, expires_at = excluded.expires_at
       where ai_layout_leases.expires_at <= now()
       returning lease_id`;
    check(
      "42 acquire gives 0 rows while live and 1 row after expiry",
      (await tx(async () => {
        const id1 = "00000000-0000-4000-8000-0000000000b1";
        const id2 = "00000000-0000-4000-8000-0000000000b2";
        const first = await c.query(acquire, [A.org, roomId, id1, m1.id, 90]);
        const held = await c.query(acquire, [A.org, roomId, id2, m1.id, 90]);
        await c.query(
          `update ai_layout_leases set started_at = now() - interval '2 seconds',
             expires_at = now() - interval '1 second' where org_id = $1 and room_id = $2`,
          [A.org, roomId],
        );
        const taken = await c.query(acquire, [A.org, roomId, id2, m1.id, 90]);
        if (first.rows.length !== 1 || held.rows.length !== 0 || taken.rows.length !== 1) {
          throw new Error("lease acquire rows");
        }
      }, false)) === null,
    );
    const wantNames = {
      ai_layout_runs: [
        "ai_layout_runs_pkey",
        "ai_layout_runs_step_check",
        "ai_layout_runs_prompt_check",
        "ai_layout_runs_provider_check",
        "ai_layout_runs_model_check",
        "ai_layout_runs_outcome_check",
        "ai_layout_runs_reason_check",
        "ai_layout_runs_summary_check",
        "ai_layout_runs_refusal_check",
        "ai_layout_runs_prompt_invalid_check",
        "ai_layout_runs_layout_summary_check",
        "ai_layout_runs_image_check",
      ],
      ai_layout_leases: ["ai_layout_leases_pkey", "ai_layout_leases_expiry_check"],
    };
    for (const [table, want] of Object.entries(wantNames)) {
      check(
        `42 ${table} constraint names are exact`,
        JSON.stringify(
          (
            await rows(`select conname as n from pg_constraint where conrelid = $1::regclass`, [
              table,
            ])
          )
            .map((r) => r.n)
            .sort(),
        ) === JSON.stringify([...want].sort()),
      );
    }
    check(
      "42 ai_layout_runs_image_check is validated",
      (
        await rows(
          `select convalidated as v from pg_constraint
             where conrelid = 'ai_layout_runs'::regclass and conname = 'ai_layout_runs_image_check'`,
        )
      )[0]?.v === true,
    );
    check(
      "42 index names are exact",
      JSON.stringify(
        (
          await rows(
            `select indexname as n from pg_indexes where tablename in ('ai_layout_runs', 'ai_layout_leases')`,
          )
        )
          .map((r) => r.n)
          .sort(),
      ) ===
        JSON.stringify(
          [
            "ai_layout_leases_pkey",
            "ai_layout_runs_org_room_created_idx",
            "ai_layout_runs_pkey",
          ].sort(),
        ),
    );
    check(
      "43 ai_call_log columns and types",
      (await colsOf("ai_call_log")) ===
        wantCols({
          org_id: "uuid:NO",
          id: "uuid:NO",
          op: "text:NO",
          created_at: "timestamp with time zone:NO",
        }),
    );
    const callIns = (/** @type {string} */ op, /** @type {string | null} */ id = null) =>
      c.query(
        `insert into ai_call_log (org_id, id, op) values ($1, coalesce($3::uuid, gen_random_uuid()), $2)`,
        [A.org, op, id],
      );
    check(
      "43 valid ops accepted",
      (await tx(async () => {
        await callIns("models");
        await callIns("test");
        await callIns("size");
      }, false)) === null,
    );
    check(
      "43 bad op refused (23514)",
      refused(
        await tx(async () => {
          await callIns("generate");
        }, false),
        "23514",
        "ai_call_log_op_check",
      ),
    );
    check(
      "43 duplicate (org_id, id) refused (23505)",
      refused(
        await tx(async () => {
          const id = "00000000-0000-4000-8000-0000000000c1";
          await callIns("size", id);
          await callIns("size", id);
        }, false),
        "23505",
        "ai_call_log_pkey",
      ),
    );
    check(
      "43 ai_call_log constraint and index names are exact",
      JSON.stringify(
        (
          await rows(
            `select conname as n from pg_constraint where conrelid = 'ai_call_log'::regclass`,
          )
        )
          .map((r) => r.n)
          .sort(),
      ) === JSON.stringify(["ai_call_log_op_check", "ai_call_log_pkey"]) &&
        JSON.stringify(
          (await rows(`select indexname as n from pg_indexes where tablename = 'ai_call_log'`))
            .map((r) => r.n)
            .sort(),
        ) === JSON.stringify(["ai_call_log_org_op_created_idx", "ai_call_log_pkey"]),
    );
  }

  // 44 room plan image (SIM-119.6)
  {
    const bB = seedRows(B);
    const roomB44 = bB.uid("5", 1);
    const bytes = Buffer.alloc(8, 7);
    const sha = Buffer.alloc(32, 1);
    const ins = (
      /** @type {string} */ org,
      /** @type {string} */ room,
      /** @type {Record<string, unknown>} */ o = {},
    ) =>
      q(
        `insert into room_plan_image (org_id, room_id, mime, width, height, size_bytes, sha256, bytes, opacity, version, uploaded_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          org,
          room,
          o.mime ?? "image/png",
          o.width ?? 10,
          o.height ?? 10,
          o.size ?? 8,
          o.sha ?? sha,
          o.bytes ?? bytes,
          o.opacity ?? 40,
          o.version ?? 1,
          m1.id,
        ],
      );
    const attempt = (/** @type {Record<string, unknown>} */ o = {}) =>
      tx(ins(A.org, roomA, o), false);
    check(
      "44 columns and types",
      JSON.stringify(
        (
          await rows(
            `select column_name as n, data_type as t, is_nullable as nl from information_schema.columns
             where table_name = 'room_plan_image' order by ordinal_position`,
          )
        ).map((r) => `${r.n}:${r.t}:${r.nl}`),
      ) ===
        JSON.stringify([
          "org_id:uuid:NO",
          "room_id:uuid:NO",
          "mime:text:NO",
          "width:integer:NO",
          "height:integer:NO",
          "size_bytes:integer:NO",
          "sha256:bytea:NO",
          "bytes:bytea:NO",
          "opacity:smallint:NO",
          "version:integer:NO",
          "uploaded_by:uuid:NO",
          "uploaded_at:timestamp with time zone:NO",
        ]),
    );
    check(
      "44 constraint names are exact",
      JSON.stringify(
        (
          await rows(
            `select conname as n from pg_constraint where conrelid = 'room_plan_image'::regclass order by conname`,
          )
        ).map((r) => r.n),
      ) ===
        JSON.stringify([
          "room_plan_image_dims_check",
          "room_plan_image_mime_check",
          "room_plan_image_opacity_check",
          "room_plan_image_pkey",
          "room_plan_image_room_fkey",
          "room_plan_image_sha256_check",
          "room_plan_image_size_check",
          "room_plan_image_version_check",
        ]),
    );
    check(
      "44 index names are exact",
      JSON.stringify(
        (
          await rows(`select indexname as n from pg_indexes where tablename = 'room_plan_image'`)
        ).map((r) => r.n),
      ) === JSON.stringify(["room_plan_image_pkey"]),
    );
    const fk = await rows(
      `select confdeltype as d, confrelid::regclass::text as t from pg_constraint
       where conname = 'room_plan_image_room_fkey'`,
    );
    check(
      "44 FK (org, room) to rooms on delete cascade",
      fk.length === 1 && fk[0].d === "c" && fk[0].t === "rooms",
    );
    check(
      "44 bytes storage is external, defaults opacity 40 and version 1",
      (
        await rows(
          `select a.attstorage as s from pg_attribute a
           where a.attrelid = 'room_plan_image'::regclass and a.attname = 'bytes'`,
        )
      )[0].s === "e" &&
        (
          await rows(
            `select column_name as n, column_default as d from information_schema.columns
             where table_name = 'room_plan_image' and column_name in ('opacity', 'version') order by column_name`,
          )
        )
          .map((r) => `${r.n}=${r.d}`)
          .join() === "opacity=40,version=1",
    );
    check("44 valid row accepted", (await attempt()) === null);
    for (const [label, o] of /** @type {[string, Record<string, unknown>][]} */ ([
      ["mime image/gif", { mime: "image/gif" }],
      ["width 0", { width: 0 }],
      ["width 2049", { width: 2049 }],
      ["height 0", { height: 0 }],
      ["height 2049", { height: 2049 }],
      ["size 0", { size: 0, bytes: Buffer.alloc(0) }],
      ["size 2097153", { size: 2097153, bytes: Buffer.alloc(2097153) }],
      ["size <> octet_length", { size: 9 }],
      ["31-byte sha256", { sha: Buffer.alloc(31, 1) }],
      ["opacity 45", { opacity: 45 }],
      ["opacity 110", { opacity: 110 }],
      ["opacity -10", { opacity: -10 }],
      ["version 0", { version: 0 }],
    ])) {
      check(`44 refuses ${label} (23514)`, refused(await attempt(o), "23514"));
    }
    check(
      "44 second row for the same room refused (23505)",
      refused(
        await tx(async () => {
          await ins(A.org, roomA)();
          await ins(A.org, roomA)();
        }, false),
        "23505",
        "room_plan_image_pkey",
      ),
    );
    check(
      "44 org A with org B's room refused (23503)",
      refused(await tx(ins(A.org, roomB44), false), "23503", "room_plan_image_room_fkey"),
    );
    check(
      "44 room delete cascades the image row",
      (await (async () => {
        await c.query("begin");
        try {
          const r = await c.query(
            `insert into rooms (org_id, code, name) values ($1, 'PI44', 'n') returning id`,
            [A.org],
          );
          const id = r.rows[0].id;
          await ins(A.org, id)();
          await c.query("delete from rooms where org_id = $1 and id = $2", [A.org, id]);
          const n = await c.query(
            "select count(*)::int as n from room_plan_image where org_id = $1 and room_id = $2",
            [A.org, id],
          );
          return n.rows[0].n;
        } finally {
          await c.query("rollback");
        }
      })()) === 0,
    );
  }

  // 45 lottery (SIM-214)
  {
    const bm = seedRows(B).members[0].id;
    const T0 = Date.parse("2026-12-20T00:00:00Z");
    const at = (/** @type {number} */ min) => new Date(T0 + min * 60_000).toISOString();
    const mkDraw = async (
      /** @type {string} */ org,
      /** @type {number} */ no = 1,
      /** @type {Record<string, unknown>} */ o = {},
    ) =>
      (
        await c.query(
          `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, seed_added,
                                      carry_in, commitment, number, salt, status)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
          [
            org,
            no,
            o.openedAt ?? at(no * 240 - 240),
            o.salesCloseAt ?? at(no * 240 - 1),
            o.drawAt ?? at(no * 240),
            o.price ?? 10,
            o.seedAdded ?? 0,
            o.carryIn ?? 0,
            o.commitment ?? Buffer.alloc(32),
            o.number ?? 7,
            o.salt ?? Buffer.alloc(16),
            o.status ?? "open",
          ],
        )
      ).rows[0].id;
    const draw =
      (/** @type {string} */ org, /** @type {number} */ no = 1, o = {}) =>
      async () => {
        await mkDraw(org, no, o);
      };
    const mkLedger = async (
      /** @type {string} */ org,
      /** @type {string} */ member,
      /** @type {string} */ source,
      /** @type {number} */ amount,
      /** @type {string | null} */ reverses = null,
      /** @type {string} */ ref = randomUUID(),
    ) =>
      (
        await c.query(
          `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, earn_month)
           values ($1, $2, $3, $4, $5, $6, 'system', $7, '2000-01-01') returning id`,
          [
            org,
            member,
            amount,
            source,
            ref,
            source === "grant" || source === "reversal" ? "because" : null,
            reverses,
          ],
        )
      ).rows[0].id;
    const mkTicket = async (
      /** @type {string} */ org,
      /** @type {string} */ drawId,
      /** @type {string} */ member,
      /** @type {Record<string, unknown>} */ o = {},
    ) => {
      const id = /** @type {string} */ (o.id ?? randomUUID());
      const ledgerId =
        o.ledgerId ??
        (await mkLedger(org, member, "lottery_ticket", -Number(o.price ?? 10), null, id));
      await c.query(
        `insert into lottery_tickets (id, org_id, draw_id, member_id, number, price_paid, request_id, ledger_id, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          id,
          org,
          drawId,
          member,
          o.number ?? 5,
          o.price ?? 10,
          o.requestId ?? randomUUID(),
          ledgerId,
          o.status ?? "active",
        ],
      );
      return id;
    };
    const names = async (/** @type {string} */ sql, /** @type {unknown[]} */ p = []) =>
      JSON.stringify((await rows(sql, p)).map((r) => r.n).sort());
    const consOf = (/** @type {string} */ t) =>
      names(
        `select conname as n from pg_constraint where conrelid = '${t}'::regclass and contype <> 'n'`,
      );

    check(
      "45 the three tables exist",
      (await names(
        `select relname as n from pg_class where relkind = 'r' and relname in ('lottery_settings', 'lottery_draws', 'lottery_tickets')`,
      )) === JSON.stringify(["lottery_draws", "lottery_settings", "lottery_tickets"]),
    );
    check(
      "45 lottery_settings constraint names are exact",
      (await consOf("lottery_settings")) ===
        JSON.stringify(
          [
            "lottery_settings_pkey",
            "lottery_settings_interval_minutes_check",
            "lottery_settings_price_check",
            "lottery_settings_jackpot_check",
            "lottery_settings_carried_check",
            "lottery_settings_two_digit_prize_check",
          ].sort(),
        ),
    );
    check(
      "45 lottery_draws constraint names are exact",
      (await consOf("lottery_draws")) ===
        JSON.stringify(
          [
            "lottery_draws_pkey",
            "lottery_draws_org_draw_no_key",
            "lottery_draws_org_draw_at_key",
            "lottery_draws_draw_no_check",
            "lottery_draws_times_check",
            "lottery_draws_price_check",
            "lottery_draws_seed_check",
            "lottery_draws_carry_check",
            "lottery_draws_number_check",
            "lottery_draws_commitment_check",
            "lottery_draws_salt_check",
            "lottery_draws_status_check",
            "lottery_draws_result_check",
            "lottery_draws_match_rule_check",
            "lottery_draws_two_digit_prize_check",
            "lottery_draws_two_digit_check",
          ].sort(),
        ),
    );
    check(
      "45 lottery_tickets constraint names are exact",
      (await consOf("lottery_tickets")) ===
        JSON.stringify(
          [
            "lottery_tickets_pkey",
            "lottery_tickets_draw_fkey",
            "lottery_tickets_member_fkey",
            "lottery_tickets_ledger_fkey",
            "lottery_tickets_org_draw_member_number_key",
            "lottery_tickets_org_member_request_number_key",
            "lottery_tickets_org_ledger_key",
            "lottery_tickets_number_check",
            "lottery_tickets_price_check",
            "lottery_tickets_status_check",
            "lottery_tickets_digit_set_check",
            "lottery_tickets_digits_matched_check",
            "lottery_tickets_org_draw_member_digit_set_key",
          ].sort(),
        ),
    );
    check(
      "45 index names are exact",
      (await names(
        `select indexname as n from pg_indexes where tablename in ('lottery_settings', 'lottery_draws', 'lottery_tickets')
         and indexname not like '%\\_key' and indexname not like '%\\_pkey'`,
      )) ===
        JSON.stringify(
          [
            "lottery_draws_org_open_idx",
            "lottery_tickets_org_draw_number_idx",
            "lottery_tickets_org_member_created_idx",
          ].sort(),
        ),
    );
    check(
      "45 guard triggers exist on lottery_tickets and lottery_draws",
      (await names(
        `select tgname as n from pg_trigger where tgrelid = 'lottery_tickets'::regclass and not tgisinternal`,
      )) ===
        JSON.stringify([
          "lottery_tickets_before_insert_trg",
          "lottery_tickets_guard_trg",
          "lottery_tickets_no_truncate_trg",
        ]) &&
        (await names(
          `select tgname as n from pg_trigger where tgrelid = 'lottery_draws'::regclass and not tgisinternal`,
        )) === JSON.stringify(["lottery_draws_guard_trg", "lottery_draws_no_truncate_trg"]),
    );
    check(
      "45 no ticket_cap column and no cap check on settings or draws",
      (
        await rows(
          `select 1 from information_schema.columns
         where table_schema = current_schema() and column_name = 'ticket_cap'
           and table_name in ('lottery_settings', 'lottery_draws')`,
        )
      ).length === 0 &&
        (
          await rows(
            `select 1 from pg_constraint where conrelid in ('lottery_settings'::regclass, 'lottery_draws'::regclass)
           and conname like '%cap\\_check'`,
          )
        ).length === 0,
    );

    // settings
    const setIns = (/** @type {string} */ col, /** @type {number} */ v) =>
      q(`insert into lottery_settings (org_id, ${col}) values ($1, $2)`, [randomUUID(), v]);
    check(
      "45 settings defaults: off, 240 min, price 10, starting 1000, names on, carried 0",
      await (async () => {
        const org = randomUUID();
        await c.query("insert into lottery_settings (org_id) values ($1)", [org]);
        const r = (await rows("select * from lottery_settings where org_id = $1", [org]))[0];
        await c.query("delete from lottery_settings where org_id = $1", [org]);
        return (
          r.enabled === false &&
          !("draw_interval_hours" in r) &&
          r.ticket_price === 10 &&
          r.starting_jackpot === 1000 &&
          r.show_winner_names === true &&
          r.carried_jackpot === 0 &&
          r.updated_by === null &&
          r.draw_interval_minutes === 240 &&
          r.schedule_anchor_at === null
        );
      })(),
    );
    for (const [col, oks, bads, con] of /** @type {[string, number[], number[], string][]} */ ([
      ["draw_interval_minutes", [1, 1440], [0, 1441], "lottery_settings_interval_minutes_check"],
      ["ticket_price", [1, 1000], [0, 1001], "lottery_settings_price_check"],
      ["starting_jackpot", [0, 100000], [-1, 100001], "lottery_settings_jackpot_check"],
      ["carried_jackpot", [0, 99999999], [-1, 100000000], "lottery_settings_carried_check"],
    ])) {
      let ok = true;
      for (const v of oks) ok = ok && (await tx(setIns(col, v), false)) === null;
      for (const v of bads) ok = ok && refused(await tx(setIns(col, v), false), "23514", con);
      check(`45 settings ${col}: ${oks.join(",")} accepted; ${bads.join(",")} refused`, ok);
    }
    check(
      "45 a second settings row for one org refused (23505)",
      refused(
        await tx(async () => {
          const org = randomUUID();
          await c.query("insert into lottery_settings (org_id) values ($1)", [org]);
          await c.query("insert into lottery_settings (org_id) values ($1)", [org]);
        }, false),
        "23505",
        "lottery_settings_pkey",
      ),
    );

    // draws
    check("45 a valid open draw accepted", (await tx(draw(A.org), false)) === null);
    for (const [
      label,
      no,
      o,
      con,
    ] of /** @type {[string, number, Record<string, unknown>, string][]} */ ([
      ["draw_no 0", 0, {}, "lottery_draws_draw_no_check"],
      ["number -1", 1, { number: -1 }, "lottery_draws_number_check"],
      ["number 1000", 1, { number: 1000 }, "lottery_draws_number_check"],
      ["31-byte commitment", 1, { commitment: Buffer.alloc(31) }, "lottery_draws_commitment_check"],
      ["33-byte commitment", 1, { commitment: Buffer.alloc(33) }, "lottery_draws_commitment_check"],
      ["15-byte salt", 1, { salt: Buffer.alloc(15) }, "lottery_draws_salt_check"],
      ["65-byte salt", 1, { salt: Buffer.alloc(65) }, "lottery_draws_salt_check"],
      [
        "sales close after draw",
        1,
        { salesCloseAt: at(10), drawAt: at(5) },
        "lottery_draws_times_check",
      ],
      [
        "opened after sales close",
        1,
        { openedAt: at(10), salesCloseAt: at(5), drawAt: at(20) },
        "lottery_draws_times_check",
      ],
      ["price 0", 1, { price: 0 }, "lottery_draws_price_check"],
      ["price 1001", 1, { price: 1001 }, "lottery_draws_price_check"],
      ["seed -1", 1, { seedAdded: -1 }, "lottery_draws_seed_check"],
      [
        "carry 99999999 + seed 1",
        1,
        { carryIn: 99999999, seedAdded: 1 },
        "lottery_draws_carry_check",
      ],
    ])) {
      check(
        `45 draw refuses ${label} (23514)`,
        refused(await tx(draw(A.org, no, o), false), "23514", con),
      );
    }
    check(
      "45 draw number 0 and 999 accepted",
      (await tx(async () => {
        await mkDraw(A.org, 1, { number: 0 });
        await mkDraw(A.org, 2, { number: 999 });
      }, false)) === null,
    );
    check(
      "45 draw status 'cancelled' refused (23514)",
      refused(await tx(draw(A.org, 1, { status: "cancelled" }), false), "23514", undefined),
    );
    const settle = (
      /** @type {string} */ org,
      /** @type {string} */ id,
      /** @type {(number | null)[]} */ [jackpot, winners, prize, remainder],
      /** @type {string | null} */ settledAt = at(300),
    ) =>
      q(
        `update lottery_draws set status = 'settled', jackpot = $3, winning_ticket_count = $4, prize_per_ticket = $5,
                remainder_out = $6, settled_at = $7 where org_id = $1 and id = $2`,
        [org, id, jackpot, winners, prize, remainder, settledAt],
      );
    const onDraw = (
      /** @type {(id: string) => () => Promise<void>} */ fn,
      /** @type {number} */ no = 1,
      /** @type {Record<string, unknown>} */ o = {},
    ) =>
      tx(async () => {
        await fn(await mkDraw(A.org, no, o))();
      }, false);
    check(
      "45 open draw with a jackpot or settled_at set alone refused by the guard; settled draw without settled_at or jackpot refused",
      refused(
        await onDraw((id) => q("update lottery_draws set jackpot = 5 where id = $1", [id])),
        "55000",
        "lottery_draws_append_only",
      ) &&
        refused(
          await onDraw((id) =>
            q("update lottery_draws set settled_at = now() where id = $1", [id]),
          ),
          "55000",
          "lottery_draws_append_only",
        ) &&
        refused(
          await onDraw((id) => settle(A.org, id, [10, 0, 0, 10], null)),
          "23514",
          "lottery_draws_result_check",
        ) &&
        refused(
          await onDraw((id) => settle(A.org, id, [null, 0, 0, 10])),
          "23514",
          "lottery_draws_result_check",
        ),
    );
    check(
      "45 settled: jackpot 99999999 accepted, 100000000 refused; prize x winners + remainder > jackpot refused",
      (await onDraw((id) => settle(A.org, id, [99999999, 0, 0, 99999999]))) === null &&
        refused(
          await onDraw((id) => settle(A.org, id, [100000000, 0, 0, 0])),
          "23514",
          "lottery_draws_result_check",
        ) &&
        refused(
          await onDraw((id) => settle(A.org, id, [1000, 2, 500, 1])),
          "23514",
          "lottery_draws_result_check",
        ),
    );
    check(
      "45 settlement shapes accepted (no winner; 2 x 500 + 1 = 1001)",
      (await onDraw((id) => settle(A.org, id, [1000, 0, 0, 1000]))) === null &&
        (await onDraw((id) => settle(A.org, id, [1001, 2, 500, 1]))) === null,
    );
    {
      const upd = (/** @type {string} */ id, /** @type {string} */ set) =>
        q(`update lottery_draws set ${set} where id = $1`, [id]);
      const settleSet = `status = 'settled', jackpot = 10, winning_ticket_count = 0, prize_per_ticket = 0,
        remainder_out = 10, settled_at = now()`;
      const G = "lottery_draws_append_only";
      check(
        "45 draw guard: number, salt, commitment, draw_at, draw_no, ticket_price, opened_at on an open draw refused (55000)",
        await (async () => {
          for (const set of [
            "number = 8",
            "salt = decode('00112233445566778899aabbccddeeff', 'hex')",
            "commitment = decode(repeat('ab', 32), 'hex')",
            "draw_at = draw_at + interval '1 minute'",
            "draw_no = 9",
            "ticket_price = 11",
            "opened_at = opened_at - interval '1 minute'",
          ])
            if (!refused(await onDraw((id) => upd(id, set)), "55000", G)) return false;
          return true;
        })(),
      );
      check(
        "45 draw guard: carry_in and seed_added on an open draw accepted; open -> settled accepted",
        (await onDraw((id) => upd(id, "carry_in = 500, seed_added = 1000"))) === null &&
          (await onDraw((id) => upd(id, settleSet))) === null,
      );
      check(
        "45 draw guard: open -> settled with carry_in and seed_added changed too accepted",
        (await onDraw((id) => upd(id, `${settleSet}, carry_in = 5, seed_added = 7`))) === null,
      );
      check(
        "45 draw guard: open -> settled with number, salt or commitment changed too refused (55000)",
        refused(await onDraw((id) => upd(id, `${settleSet}, number = 8`)), "55000", G) &&
          refused(
            await onDraw((id) =>
              upd(id, `${settleSet}, salt = decode('00112233445566778899aabbccddeeff', 'hex')`),
            ),
            "55000",
            G,
          ) &&
          refused(
            await onDraw((id) =>
              upd(id, `${settleSet}, commitment = decode(repeat('ab', 32), 'hex')`),
            ),
            "55000",
            G,
          ),
      );
      const onSettled = (/** @type {string} */ set) =>
        tx(async () => {
          const id = await mkDraw(A.org, 1);
          await upd(id, settleSet)();
          await upd(id, set)();
        }, false);
      check(
        "45 draw guard: a settled draw cannot change; settled -> open refused (55000)",
        refused(await onSettled("jackpot = 11, remainder_out = 11"), "55000", G) &&
          refused(await onSettled("carry_in = 5"), "55000", G) &&
          refused(
            await onSettled(`status = 'open', jackpot = null, winning_ticket_count = null,
              prize_per_ticket = null, remainder_out = null, settled_at = null`),
            "55000",
            G,
          ),
      );
      check(
        "45 draw guard: delete and truncate refused (55000)",
        refused(
          await onDraw((id) => q("delete from lottery_draws where id = $1", [id])),
          "55000",
          G,
        ) &&
          refused(
            await tx(q("truncate lottery_draws, lottery_tickets"), false),
            "55000",
            undefined,
          ),
      );
    }
    check(
      "45 duplicate draw_no and duplicate draw_at refused (23505)",
      refused(
        await tx(async () => {
          await mkDraw(A.org, 1);
          await mkDraw(A.org, 1, { openedAt: at(8000), salesCloseAt: at(8999), drawAt: at(9000) });
        }, false),
        "23505",
        "lottery_draws_org_draw_no_key",
      ) &&
        refused(
          await tx(async () => {
            await mkDraw(A.org, 1);
            await mkDraw(A.org, 2, { drawAt: at(240), salesCloseAt: at(239), openedAt: at(0) });
          }, false),
          "23505",
          "lottery_draws_org_draw_at_key",
        ),
    );
    check(
      "45 two open draws in one org accepted",
      (await tx(async () => {
        await mkDraw(A.org, 1);
        await mkDraw(A.org, 2);
      }, false)) === null,
    );
    check(
      "45 the same draw_no and draw_at in two orgs accepted",
      (await tx(async () => {
        await mkDraw(A.org, 1);
        await mkDraw(B.org, 1);
      }, false)) === null,
    );

    // tickets
    const withDraw = (/** @type {(id: string) => Promise<unknown>} */ fn) =>
      tx(async () => {
        await fn(await mkDraw(A.org, 1));
      }, false);
    check(
      "45 a valid ticket with its ledger row (ref = ticket id) accepted",
      (await withDraw(async (d) => {
        const id = await mkTicket(A.org, d, m1.id);
        const r = await rows(
          `select l.ref, l.source from lottery_tickets t join points_ledger l on l.org_id = t.org_id and l.id = t.ledger_id
           where t.id = $1`,
          [id],
        );
        if (r.length !== 1 || r[0].ref !== id || r[0].source !== "lottery_ticket")
          throw new Error("ref");
      })) === null,
    );
    for (const [label, o, con] of /** @type {[string, Record<string, unknown>, string][]} */ ([
      ["number -1", { number: -1 }, "lottery_tickets_number_check"],
      ["number 1000", { number: 1000 }, "lottery_tickets_number_check"],
      ["price_paid 1001", { price: 1001 }, "lottery_tickets_price_check"],
      ["status 'void'", { status: "void" }, "lottery_tickets_status_check"],
    ])) {
      check(
        `45 ticket refuses ${label} (23514)`,
        refused(await withDraw((d) => mkTicket(A.org, d, m1.id, o)), "23514", con),
      );
    }
    check(
      "45 same member and number twice in a draw refused (23505); another member accepted",
      refused(
        await withDraw(async (d) => {
          await mkTicket(A.org, d, m1.id, { number: 42 });
          await mkTicket(A.org, d, m1.id, { number: 42 });
        }),
        "23505",
        "lottery_tickets_org_draw_member_number_key",
      ) &&
        (await withDraw(async (d) => {
          await mkTicket(A.org, d, m1.id, { number: 42 });
          await mkTicket(A.org, d, m2.id, { number: 42 });
        })) === null,
    );
    check(
      "45 same (member, request id, number) twice refused (23505); another number accepted",
      refused(
        await withDraw(async (d) => {
          const requestId = randomUUID();
          await mkTicket(A.org, d, m1.id, { number: 1, requestId });
          await mkTicket(A.org, d, m1.id, { number: 1, requestId });
        }),
        "23505",
        undefined,
      ) &&
        (await withDraw(async (d) => {
          const requestId = randomUUID();
          await mkTicket(A.org, d, m1.id, { number: 1, requestId });
          await mkTicket(A.org, d, m1.id, { number: 2, requestId });
        })) === null,
    );
    check(
      "45 two tickets on one ledger row refused (23514 ledger_match: ref is the first ticket's id)",
      refused(
        await withDraw(async (d) => {
          const first = randomUUID();
          const l = await mkLedger(A.org, m1.id, "lottery_ticket", -10, null, first);
          await mkTicket(A.org, d, m1.id, { id: first, number: 1, ledgerId: l });
          await mkTicket(A.org, d, m1.id, { number: 2, ledgerId: l });
        }),
        "23514",
        "lottery_tickets_ledger_match",
      ),
    );
    check(
      "45 ticket debit tie: another member's row, a grant row, a wrong amount, a wrong ref refused (23514 lottery_tickets_ledger_match); the right one accepted",
      await (async () => {
        const bad = async (/** @type {(d: string, id: string) => Promise<string>} */ mk) =>
          refused(
            await withDraw(async (d) => {
              const id = randomUUID();
              await mkTicket(A.org, d, m1.id, { id, ledgerId: await mk(d, id) });
            }),
            "23514",
            "lottery_tickets_ledger_match",
          );
        return (
          (await bad((_d, id) => mkLedger(A.org, m2.id, "lottery_ticket", -10, null, id))) &&
          (await bad((_d, id) => mkLedger(A.org, m1.id, "grant", 10, null, id))) &&
          (await bad((_d, id) => mkLedger(A.org, m1.id, "lottery_ticket", -9, null, id))) &&
          (await bad(() => mkLedger(A.org, m1.id, "lottery_ticket", -10))) &&
          (await withDraw(async (d) => void (await mkTicket(A.org, d, m1.id, { price: 25 })))) ===
            null
        );
      })(),
    );
    check(
      "45 guard: delete, truncate and any update but active -> won|lost refused (55000)",
      refused(
        await withDraw(async (d) => {
          const id = await mkTicket(A.org, d, m1.id);
          await c.query("delete from lottery_tickets where id = $1", [id]);
        }),
        "55000",
        "lottery_tickets_append_only",
      ) &&
        refused(
          await tx(q("truncate lottery_tickets"), false),
          "55000",
          "lottery_tickets_append_only",
        ) &&
        refused(
          await withDraw(async (d) => {
            const id = await mkTicket(A.org, d, m1.id);
            await c.query("update lottery_tickets set number = 6 where id = $1", [id]);
          }),
          "55000",
          "lottery_tickets_append_only",
        ) &&
        refused(
          await withDraw(async (d) => {
            const id = await mkTicket(A.org, d, m1.id, { status: "won" });
            await c.query("update lottery_tickets set status = 'lost' where id = $1", [id]);
          }),
          "55000",
          "lottery_tickets_append_only",
        ),
    );
    check(
      "45 guard: active -> won and active -> lost accepted",
      (await withDraw(async (d) => {
        const w = await mkTicket(A.org, d, m1.id, { number: 1 });
        const l = await mkTicket(A.org, d, m1.id, { number: 2 });
        await c.query("update lottery_tickets set status = 'won' where id = $1", [w]);
        await c.query("update lottery_tickets set status = 'lost' where id = $1", [l]);
      })) === null,
    );

    // R6: another org's draw, member and ledger row
    check(
      "45 a ticket on another org's draw (23503), member or ledger row (23514 ledger_match) refused",
      refused(
        await tx(async () => {
          const dB = await mkDraw(B.org, 1);
          await mkTicket(A.org, dB, m1.id);
        }, false),
        "23503",
        "lottery_tickets_draw_fkey",
      ) &&
        refused(
          await withDraw(async (d) => {
            const l = await mkLedger(A.org, m1.id, "lottery_ticket", -10);
            await mkTicket(A.org, d, bm, { ledgerId: l });
          }),
          "23514",
          "lottery_tickets_ledger_match",
        ) &&
        refused(
          await withDraw(async (d) => {
            const l = await mkLedger(B.org, bm, "lottery_ticket", -10);
            await mkTicket(A.org, d, m1.id, { ledgerId: l });
          }),
          "23514",
          "lottery_tickets_ledger_match",
        ),
    );

    // ledger
    for (const [src, right] of /** @type {[string, number][]} */ ([
      ["lottery_ticket", -10],
      ["lottery_prize", 25],
    ])) {
      check(
        `45 ledger ${src} right sign accepted`,
        (await tx(async () => void (await mkLedger(A.org, m1.id, src, right)), false)) === null,
      );
      check(
        `45 ledger ${src} wrong sign refused`,
        refused(
          await tx(async () => void (await mkLedger(A.org, m1.id, src, -right)), false),
          "23514",
          "points_ledger_sign_check",
        ),
      );
      check(
        `45 reversal of a ${src} row refused (reversal_rule)`,
        refused(
          await tx(async () => {
            const id = await mkLedger(A.org, m1.id, src, right);
            await mkLedger(A.org, m1.id, "reversal", -right, id);
          }, false),
          "23514",
          "points_ledger_reversal_rule",
        ),
      );
    }
    check(
      "45 all 13 old sources accepted with the right sign",
      (await tx(async () => {
        const neg = ["purchase", "music_upload", "music_queue", "music_skip"];
        const olds = [
          "checkin",
          "checkin_early",
          "device_return_on_time",
          "profile_complete",
          "mission",
          "kudos",
          "grant",
          "purchase",
          "music_upload",
          "music_queue",
          "music_skip",
          "music_refund",
        ];
        for (const src of olds) await mkLedger(A.org, m1.id, src, neg.includes(src) ? -3 : 3);
        const g = await mkLedger(A.org, m1.id, "grant", 7);
        await mkLedger(A.org, m1.id, "reversal", -7, g);
      }, false)) === null,
    );

    // notifications
    const ntf = (/** @type {string} */ kind, entity = "points") =>
      q(
        `insert into notifications (org_id, member_id, kind, entity_type, entity_id, payload)
         values ($1, $2, $3, $4, $5, '{}'::jsonb)`,
        [A.org, m1.id, kind, entity, randomUUID()],
      );
    check(
      "45 lottery_result with entity type points accepted; every previous kind still accepted; unknown refused",
      (await tx(async () => {
        await ntf("lottery_result")();
        for (const k of [
          "seat_request_approved",
          "seat_request_rejected",
          "seat_assigned",
          "seat_released",
          "device_transfer_waiting",
          "device_return_confirmed",
          "device_extension_approved",
          "device_extension_rejected",
          "work_seat_request",
          "work_device_return",
          "work_device_extension",
          "device_import_assigned",
          "chat_mention",
          "points_granted",
          "points_reversed",
          "mission_claim_approved",
          "mission_claim_rejected",
          "kudos_received",
        ]) {
          await ntf(k)();
        }
      }, false)) === null &&
        refused(await tx(ntf("lottery_other"), false), "23514", "notifications_kind_check"),
    );

    // kiosk
    const kioskRow = async (/** @type {string} */ org) =>
      (
        await rows("select * from map_items where org_id = $1 and builtin_key = 'kiosk.lottery'", [
          org,
        ])
      )[0];
    const kioskNew = randomUUID();
    await addMemberTo(kioskNew)();
    const kn = await kioskRow(kioskNew);
    check(
      "45 a fresh org's seed has kiosk.lottery: kiosk lottery, games, 2x1, not hidden",
      kn !== undefined &&
        kn.name === "kiosk lottery" &&
        kn.group_name === "games" &&
        kn.w === 2 &&
        kn.h === 1 &&
        kn.hidden === false,
    );
    check(
      "45 orgs seeded before the migration got the backfilled row (stage2Org, oldMemberOrg, kioskPlainOrg)",
      (await kioskRow(stage2Org))?.name === "kiosk lottery" &&
        (await kioskRow(oldMemberOrg))?.name === "kiosk lottery" &&
        (await kioskRow(kioskPlainOrg))?.name === "kiosk lottery",
    );
    check(
      "45 a name clash gets (built-in) and the renamed row stays",
      (await kioskRow(kioskClashOrg))?.name === "kiosk lottery (built-in)" &&
        (
          await rows(
            "select name from map_items where org_id = $1 and builtin_key = 'plant.small'",
            [kioskClashOrg],
          )
        )[0]?.name === "Kiosk  Lottery",
    );
    check(
      "45 rows written by the previous image survive (old-kind notification, grant)",
      (
        await Promise.all(
          [kioskClashOrg, kioskPlainOrg].map(
            async (org) =>
              (
                await rows(
                  "select 1 from notifications where org_id = $1 and kind = 'seat_assigned'",
                  [org],
                )
              ).length === 1 &&
              (
                await rows("select 1 from points_ledger where org_id = $1 and ref = 'stage6'", [
                  org,
                ])
              ).length === 1,
          ),
        )
      ).every(Boolean),
    );
    // SIM-224: the kiosk widening on orgs that held the 1 x 1 row.
    const wideFixture = async (/** @type {string} */ org, /** @type {string} */ key) =>
      (
        await rows(
          "select tile_x, tile_y from layout_fixtures where org_id = $1 and sprite_key = $2",
          [org, key],
        )
      )[0];
    const wideVersion = async (/** @type {string} */ org) =>
      (
        await rows("select layout_version from rooms where org_id = $1 and id = $2", [
          org,
          wideRooms[org],
        ])
      )[0].layout_version;
    check(
      "46 stage 8 orgs held 1x1 before and have 2x1 now, names kept",
      wideBefore.kioskRows.every((v) => v === "1x1") &&
        (await kioskRow(wideOverlapOrg))?.w === 2 &&
        (await kioskRow(wideOverlapOrg))?.h === 1 &&
        (await kioskRow(wideEdgeOrg))?.w === 2 &&
        (await kioskRow(wideEdgeOrg))?.name === "kiosk lottery",
    );
    check(
      "46 overlapping kiosk kept at x 2, room layout_version unchanged",
      (await wideFixture(wideOverlapOrg, "kiosk.lottery")).tile_x === 2 &&
        (await wideFixture(wideOverlapOrg, "jukebox")).tile_x === 3 &&
        (await wideVersion(wideOverlapOrg)) === wideBefore.versions[wideOverlapOrg],
    );
    check(
      "46 last-column kiosk moved to x 3, layout_version +1",
      (await wideFixture(wideEdgeOrg, "kiosk.lottery")).tile_x === 3 &&
        (await wideVersion(wideEdgeOrg)) === wideBefore.versions[wideEdgeOrg] + 1,
    );
    check(
      "46 rows the previous image wrote survive (other map_items unchanged)",
      JSON.stringify(
        await rows(
          `select builtin_key, name, w, h, hidden from map_items
            where org_id = $1 and builtin_key not in ('kiosk.lottery', 'arena.pet', 'table.xidach', 'table.xidach.large', 'machine.tug', 'scene.tet', 'scene.tet.bench')
              and builtin_key not like 'decor.xmas.%' and builtin_key not like 'decor.tet.%' and builtin_key not like 'floor.tet.%'
            order by builtin_key`,
          [wideOverlapOrg],
        ),
      ) === wideBefore.others,
    );
    const room = async (/** @type {string} */ org, /** @type {string} */ code) =>
      (
        await c.query(`insert into rooms (org_id, code, name) values ($1, $2, $2) returning id`, [
          org,
          code,
        ])
      ).rows[0].id;
    const place = (/** @type {string} */ org, /** @type {string} */ r, /** @type {string} */ key) =>
      q(
        `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
         values ($1, $2, null, 0, 0, 0, $3)`,
        [org, r, key],
      );
    const k1 = await room(kioskNew, "KA");
    const k2 = await room(kioskNew, "KB");
    check(
      "45 two placed kiosks in one org refused (23505); another org may place its own",
      refused(
        await tx(async () => {
          await place(kioskNew, k1, "kiosk.lottery")();
          await place(kioskNew, k2, "kiosk.lottery")();
        }, false),
        "23505",
        "layout_fixtures_org_kiosk_lottery_key",
      ) &&
        (await tx(async () => {
          await place(kioskNew, k1, "kiosk.lottery")();
          const other = randomUUID();
          await addMemberTo(other)();
          await place(other, await room(other, "KC"), "kiosk.lottery")();
        }, false)) === null,
    );
    check(
      "45 a kiosk accepted after deleting the first; other sprite keys and legacy fixtures unaffected",
      (await tx(async () => {
        await place(kioskNew, k1, "kiosk.lottery")();
        await c.query(
          "delete from layout_fixtures where org_id = $1 and sprite_key = 'kiosk.lottery'",
          [kioskNew],
        );
        await place(kioskNew, k2, "kiosk.lottery")();
        await place(kioskNew, k1, "jukebox")();
        await place(kioskNew, k2, "jukebox")();
        await c.query(
          "insert into layout_fixtures (org_id, room_id, kind) values ($1, $2, 'door'), ($1, $3, 'door')",
          [kioskNew, k1, k2],
        );
      }, false)) === null,
    );
  }

  // 46 wardrobe pets (GAME-037)
  {
    const wantPets = [
      ["cat_orange", "Orange cat", 0],
      ["cat_black", "Black cat", 1],
      ["shiba", "Shiba", 2],
      ["corgi", "Corgi", 3],
      ["butterfly", "Butterfly", 4],
      ["snake", "Snake", 5],
      ["snowman", "Snowman", 6],
      ["chibi_boy", "Chibi boy", 7],
      ["coat_boy", "Coat boy", 8],
      ["snake_white", "White snake", 9],
      ["chibi_girl", "Chibi girl", 10],
      ["dress_girl", "Dress girl", 11],
      ["suit_boy", "Suit boy", 12],
      ["dino", "Dino", 13],
      ["bell_cat", "Bell cat", 14],
      ["bear_kid", "Bear kid", 15],
      ["kungfu_kid", "Kung fu kid", 16],
      ["detective_kid", "Detective kid", 17],
      ["magician", "Magician", 18],
    ];
    const HUMANS = ["chibi_girl", "dress_girl", "suit_boy"];
    const isHuman = (/** @type {{builtin_key: string}} */ r) => HUMANS.includes(r.builtin_key);
    const SIX = ["dino", "bell_cat", "bear_kid", "kungfu_kid", "detective_kid", "magician"];
    const isSix = (/** @type {{builtin_key: string}} */ r) => SIX.includes(r.builtin_key);
    const petsOk = async (/** @type {string} */ org) => {
      const m = await rows(
        `select pets_seeded_at from character_option_catalogs where org_id = $1`,
        [org],
      );
      const p = await rows(
        `select slot, builtin_key, name, hair_mode, recolourable, price, sort, hidden, image_drive_file_id
         from wardrobe_items where org_id = $1 and slot = 'pet' order by sort`,
        [org],
      );
      return (
        m.length === 1 &&
        m[0].pets_seeded_at !== null &&
        p.length === wantPets.length &&
        p.every(
          (r, i) =>
            r.builtin_key === wantPets[i][0] &&
            r.name === wantPets[i][1] &&
            r.sort === wantPets[i][2] &&
            r.price === 500 &&
            r.recolourable === false &&
            r.hair_mode === null &&
            r.hidden === false &&
            r.image_drive_file_id === null,
        )
      );
    };
    const clothingN = async (/** @type {string} */ org) =>
      (
        await rows(
          `select count(*)::int as n from wardrobe_items where org_id = $1 and slot <> 'pet'`,
          [org],
        )
      )[0].n;
    let all46 = orgs26.length > 0;
    // Stage 10 orgs carry deliberate pet edits; 46b checks them.
    for (const o of orgs26)
      all46 =
        all46 &&
        ([
          petMoreOrg,
          snakeOrg,
          boyOrg,
          coatOrg,
          whiteOrg,
          whiteEditOrg,
          girlOrg,
          girlEditOrg,
          critterOrg,
          critterEditOrg,
        ].includes(o) ||
          (await petsOk(o)));
    check(
      "46 every pre-existing org (union) and oldRoomOrg / stage2Org / petOldOrg have pets_seeded_at and exactly the 19 bundled pets",
      all46 && (await petsOk(oldRoomOrg)) && (await petsOk(stage2Org)) && (await petsOk(petOldOrg)),
    );
    check(
      "46 petOldOrg: clothing rows written by the previous image are unchanged by the migration",
      JSON.stringify(
        await rows(
          `select * from wardrobe_items where org_id = $1 and slot <> 'pet' and builtin_key !~ '^(ao-dai|khan)-' order by builtin_key`,
          [petOldOrg],
        ),
      ) === petOldSnapshot,
    );
    const newOrg46 = randomUUID();
    const oldInsert46 = await tx(
      q(
        `insert into members (org_id, sub, email, display_name) values ($1, $2, 'n46@simap.example', 'N46')`,
        [newOrg46, randomUUID()],
      ),
    );
    check(
      "46 previous-image member insert seeds 12 clothing items and 19 pets",
      oldInsert46 === null && (await clothingN(newOrg46)) === 12 && (await petsOk(newOrg46)),
    );
    const bareOrg46 = randomUUID();
    await c.query(`select wardrobe_items_seed($1)`, [bareOrg46]);
    check(
      "46 wardrobe_items_seed on a bare org seeds 12 clothing items and 19 pets",
      (await clothingN(bareOrg46)) === 12 && (await petsOk(bareOrg46)),
    );
    await c.query(
      `update wardrobe_items set name = 'Rex', hidden = true, price = null where org_id = $1 and builtin_key = 'shiba'`,
      [A.org],
    );
    await c.query(`select wardrobe_items_seed($1)`, [A.org]);
    await c.query(`select wardrobe_pets_seed($1)`, [A.org]);
    check(
      "46 an edited pet survives a re-seed; still 19 pets",
      (
        await rows(
          `select count(*)::int as n from wardrobe_items where org_id = $1 and slot = 'pet'`,
          [A.org],
        )
      )[0].n === wantPets.length &&
        (
          await rows(
            `select 1 from wardrobe_items where org_id = $1 and builtin_key = 'shiba' and name = 'Rex' and hidden and price is null`,
            [A.org],
          )
        ).length === 1,
    );
    await c.query(`update character_option_catalogs set pets_seeded_at = null where org_id = $1`, [
      A.org,
    ]);
    await c.query(`select wardrobe_items_seed($1)`, [A.org]);
    check(
      "46 a marker reset gives still 19 pets and sets pets_seeded_at again",
      (
        await rows(
          `select count(*)::int as n from wardrobe_items where org_id = $1 and slot = 'pet'`,
          [A.org],
        )
      )[0].n === wantPets.length &&
        (
          await rows(
            `select pets_seeded_at from character_option_catalogs where org_id = $1 and pets_seeded_at is not null`,
            [A.org],
          )
        ).length === 1,
    );
    check(
      "46 constraints: slot pet and cat_orange accepted; hat, Pet, _x, a__b, a_ and a.b refused",
      (await tx(item26({ slot: "pet", key: "ferret_grey" }), false)) === null &&
        (await tx(item26({ key: "cat_orange2" }), false)) === null &&
        (await refuse26({ slot: "hat" }, "23514", "wardrobe_items_slot_check")) &&
        (await refuse26({ slot: "Pet" }, "23514", "wardrobe_items_slot_check")) &&
        (await refuse26({ key: "_x" }, "23514", "wardrobe_items_builtin_key_check")) &&
        (await refuse26({ key: "a__b" }, "23514", "wardrobe_items_builtin_key_check")) &&
        (await refuse26({ key: "a_" }, "23514", "wardrobe_items_builtin_key_check")) &&
        (await refuse26({ key: "a.b" }, "23514", "wardrobe_items_builtin_key_check")) &&
        (await refuse26(
          { slot: "pet", key: "cat_orange" },
          "23505",
          "wardrobe_items_org_builtin_key",
        )),
    );
    // 46b wardrobe_pets_more (GAME-045): per-key backfill of marked orgs, Admin edits kept, unmarked orgs seeded.
    check(
      "46b wardrobe_pets_seed is replaced (its body names snowman)",
      (
        await rows(
          `select 1 from pg_proc where proname = 'wardrobe_pets_seed' and prosrc like '%snowman%'`,
        )
      ).length === 1,
    );
    const pmRows = await petRows(petMoreOrg);
    check(
      "46b petMoreOrg has the 3 new pets, its other rows equal the snapshot",
      pmRows.length === 19 &&
        JSON.stringify(
          pmRows.filter(
            (r) =>
              !["butterfly", "snake", "snowman", "chibi_boy", "coat_boy", "snake_white"].includes(
                r.builtin_key,
              ) &&
              !isHuman(r) &&
              !isSix(r),
          ),
        ) === JSON.stringify(JSON.parse(petMoreSnapshot)) &&
        pmRows.filter((r) => ["butterfly", "snake", "snowman"].includes(r.builtin_key)).length ===
          3,
    );
    check(
      "46b snakeOrg keeps its edited snake (one row), the other starters, and gets butterfly and snowman",
      JSON.stringify(await petRows(snakeOrg, "and builtin_key = 'snake'")) === snakeSnapshot &&
        (await petRows(snakeOrg)).length === 19 &&
        JSON.stringify(
          (await petRows(snakeOrg)).filter(
            (r) =>
              !["butterfly", "snowman", "snake", "chibi_boy", "coat_boy", "snake_white"].includes(
                r.builtin_key,
              ) &&
              !isHuman(r) &&
              !isSix(r),
          ),
        ) === snakeOtherSnapshot &&
        (await petRows(snakeOrg, "and builtin_key in ('butterfly', 'snowman')")).length === 2,
    );
    check("46b unmarkedOrg has 19 pets and its marker set", await petsOk(unmarkedOrg));
    // 46c wardrobe_pets_boys (GAME-048): per-key backfill of marked orgs, Admin edits kept, unmarked orgs seeded.
    check(
      "46c wardrobe_pets_seed is replaced (its body names coat_boy)",
      (
        await rows(
          `select 1 from pg_proc where proname = 'wardrobe_pets_seed' and prosrc like '%coat_boy%'`,
        )
      ).length === 1,
    );
    const boyRows = await petRows(boyOrg);
    const isBoy = (/** @type {{builtin_key: string}} */ r) =>
      ["chibi_boy", "coat_boy"].includes(r.builtin_key);
    const isBoyOrWhite = (/** @type {{builtin_key: string}} */ r) =>
      isBoy(r) || r.builtin_key === "snake_white" || isHuman(r) || isSix(r);
    check(
      "46c boyOrg: other rows equal the snapshot; exactly 2 boy rows at sort 7, 8, price 500, visible, not recolourable",
      JSON.stringify(boyRows.filter((r) => !isBoyOrWhite(r))) ===
        JSON.stringify(JSON.parse(boyOrgSnapshot)) &&
        boyRows.filter(isBoy).length === 2 &&
        boyRows.every(
          (r) =>
            !isBoy(r) ||
            (r.price === 500 &&
              r.hidden === false &&
              r.recolourable === false &&
              r.sort === (r.builtin_key === "chibi_boy" ? 7 : 8)),
        ),
    );
    check(
      "46c coatOrg keeps its edited coat_boy (one row) and other rows, and gets chibi_boy",
      JSON.stringify(await petRows(coatOrg, "and builtin_key = 'coat_boy'")) === coatSnapshot &&
        JSON.stringify((await petRows(coatOrg)).filter((r) => !isBoyOrWhite(r))) ===
          JSON.stringify(JSON.parse(coatOtherSnapshot)) &&
        (await petRows(coatOrg, "and builtin_key = 'chibi_boy'")).length === 1,
    );
    check("46c unmarkedOrg2 has 19 pets and its marker set", await petsOk(unmarkedOrg2));
    // 46d wardrobe_pets_snake_white (GAME-051): per-key backfill of marked orgs, Admin edits kept, unmarked orgs seeded.
    check(
      "46d wardrobe_pets_seed is replaced (its body names snake_white)",
      (
        await rows(
          `select 1 from pg_proc where proname = 'wardrobe_pets_seed' and prosrc like '%snake_white%'`,
        )
      ).length === 1,
    );
    const whiteRows = await petRows(whiteOrg);
    const whiteOnly = whiteRows.filter((r) => r.builtin_key === "snake_white");
    check(
      "46d whiteOrg: other rows equal the snapshot; exactly one snake_white at sort 9, price 500, visible, not recolourable",
      JSON.stringify(
        whiteRows.filter((r) => r.builtin_key !== "snake_white" && !isHuman(r) && !isSix(r)),
      ) === JSON.stringify(JSON.parse(whiteOrgSnapshot)) &&
        whiteOnly.length === 1 &&
        whiteOnly[0].sort === 9 &&
        whiteOnly[0].price === 500 &&
        whiteOnly[0].hidden === false &&
        whiteOnly[0].recolourable === false,
    );
    check(
      "46d whiteEditOrg keeps its edited snake_white (one row) and its other rows",
      JSON.stringify(await petRows(whiteEditOrg, "and builtin_key = 'snake_white'")) ===
        whiteEditSnapshot &&
        JSON.stringify(
          (
            await petRows(
              whiteEditOrg,
              "and builtin_key not in ('snake_white', 'chibi_girl', 'dress_girl', 'suit_boy')",
            )
          ).filter((r) => !isSix(r)),
        ) === whiteEditOtherSnapshot,
    );
    check("46d unmarkedOrg3 has 19 pets and its marker set", await petsOk(unmarkedOrg3));
    check(
      "46d every older-stage pet org has exactly one snake_white",
      (
        await Promise.all(
          [boyOrg, coatOrg, petMoreOrg, snakeOrg].map(
            async (o) => (await petRows(o, "and builtin_key = 'snake_white'")).length === 1,
          ),
        )
      ).every(Boolean),
    );
    // 46e wardrobe_pets_girls_suit (GAME-053): per-key backfill of marked orgs, Admin edits kept, unmarked orgs seeded.
    check(
      "46e wardrobe_pets_seed is replaced (its body names suit_boy)",
      (
        await rows(
          `select 1 from pg_proc where proname = 'wardrobe_pets_seed' and prosrc like '%suit_boy%'`,
        )
      ).length === 1,
    );
    const girlRows = await petRows(girlOrg);
    const girlsAdded = girlRows.filter(isHuman);
    check(
      "46e girlOrg: other rows equal the snapshot; exactly 3 new rows at sort 10..12, price 500, visible, not recolourable",
      JSON.stringify(girlRows.filter((r) => !isHuman(r) && !isSix(r))) === girlOrgSnapshot &&
        girlsAdded.length === 3 &&
        girlsAdded.every(
          (r) =>
            r.price === 500 &&
            r.hidden === false &&
            r.recolourable === false &&
            r.sort === 10 + HUMANS.indexOf(r.builtin_key),
        ),
    );
    check(
      "46e girlEditOrg keeps its edited dress_girl (one row) and other rows, and gets chibi_girl and suit_boy",
      JSON.stringify(await petRows(girlEditOrg, "and builtin_key = 'dress_girl'")) ===
        girlEditSnapshot &&
        JSON.stringify(
          (await petRows(girlEditOrg)).filter(
            (r) => !["chibi_girl", "suit_boy", "dress_girl"].includes(r.builtin_key) && !isSix(r),
          ),
        ) === girlEditOtherSnapshot &&
        (await petRows(girlEditOrg, "and builtin_key in ('chibi_girl', 'suit_boy')")).length === 2,
    );
    check("46e unmarkedOrg4 has 19 pets and its marker set", await petsOk(unmarkedOrg4));
    check(
      "46e every older-stage pet org has exactly one of each of the three pets",
      (
        await Promise.all(
          [petMoreOrg, snakeOrg, boyOrg, coatOrg, whiteOrg, whiteEditOrg].map(async (o) => {
            const keys = (await petRows(o)).filter(isHuman).map((r) => r.builtin_key);
            return keys.length === 3 && new Set(keys).size === 3;
          }),
        )
      ).every(Boolean),
    );
    // 46f wardrobe_pets_six (GAME-056): per-key backfill of marked orgs, Admin edits kept, unmarked orgs seeded.
    check(
      "46f wardrobe_pets_seed is replaced (its body names magician)",
      (
        await rows(
          `select 1 from pg_proc where proname = 'wardrobe_pets_seed' and prosrc like '%magician%'`,
        )
      ).length === 1,
    );
    const critterRows = await petRows(critterOrg);
    const sixAdded = critterRows.filter(isSix);
    check(
      "46f critterOrg: other rows equal the snapshot; exactly 6 new rows at sort 13..18, price 500, visible, not recolourable",
      JSON.stringify(critterRows.filter((r) => !isSix(r))) === critterOrgSnapshot &&
        sixAdded.length === 6 &&
        sixAdded.every(
          (r) =>
            r.price === 500 &&
            r.hidden === false &&
            r.recolourable === false &&
            r.sort === 13 + SIX.indexOf(r.builtin_key),
        ),
    );
    check(
      "46f critterEditOrg keeps its edited bell_cat (one row) and other rows, and gets the other five",
      JSON.stringify(await petRows(critterEditOrg, "and builtin_key = 'bell_cat'")) ===
        critterEditSnapshot &&
        JSON.stringify((await petRows(critterEditOrg)).filter((r) => !isSix(r))) ===
          critterEditOtherSnapshot &&
        (await petRows(critterEditOrg)).filter(isSix).length === 6,
    );
    check("46f unmarkedOrg5 has 19 pets and its marker set", await petsOk(unmarkedOrg5));
    check(
      "46f every older-stage pet org has exactly one of each of the six pets",
      (
        await Promise.all(
          [petMoreOrg, snakeOrg, boyOrg, coatOrg, whiteOrg, whiteEditOrg, girlOrg, girlEditOrg].map(
            async (o) => {
              const keys = (await petRows(o)).filter(isSix).map((r) => r.builtin_key);
              return keys.length === 6 && new Set(keys).size === 6;
            },
          ),
        )
      ).every(Boolean),
    );
    check(
      "46b no org has a duplicate (org_id, builtin_key) in wardrobe_items",
      (
        await rows(
          `select 1 from wardrobe_items where builtin_key is not null group by org_id, builtin_key having count(*) > 1`,
        )
      ).length === 0,
    );
    check(
      "46 both widened checks are validated, pets_seeded_at is a nullable timestamptz, wardrobe_pets_seed exists",
      (
        await rows(
          `select 1 from pg_constraint where conname in ('wardrobe_items_slot_check', 'wardrobe_items_builtin_key_check')
             and convalidated`,
        )
      ).length === 2 &&
        (
          await rows(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'character_option_catalogs'
               and column_name = 'pets_seeded_at' and is_nullable = 'YES'
               and data_type = 'timestamp with time zone'`,
          )
        ).length === 1 &&
        (await rows(`select 1 from pg_proc where proname = 'wardrobe_pets_seed'`)).length === 1,
    );
  }

  // 47 lottery any order (SIM-234)
  {
    const cols = JSON.stringify(
      (
        await rows(
          `select table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' ||
                  coalesce(column_default, '') as n
             from information_schema.columns
            where table_schema = current_schema()
              and ((table_name = 'lottery_settings' and column_name = 'two_digit_prize')
                or (table_name = 'lottery_draws' and column_name in
                    ('match_rule', 'two_digit_prize', 'two_digit_ticket_count', 'two_digit_total_paid'))
                or (table_name = 'lottery_tickets' and column_name in ('digit_set', 'digits_matched')))`,
        )
      )
        .map((r) => r.n)
        .sort(),
    );
    check(
      "47 columns and types",
      cols ===
        JSON.stringify(
          [
            "lottery_settings.two_digit_prize:integer:NO:100",
            "lottery_draws.match_rule:text:NO:'exact'::text",
            "lottery_draws.two_digit_prize:integer:NO:0",
            "lottery_draws.two_digit_ticket_count:integer:YES:",
            "lottery_draws.two_digit_total_paid:bigint:YES:",
            "lottery_tickets.digit_set:text:YES:",
            "lottery_tickets.digits_matched:smallint:YES:",
          ].sort(),
        ),
    );
    check(
      "47 stage 11 rows read exact: match_rule exact, two_digit_prize 0, count/total null, digit_set/digits_matched null; settings two_digit_prize 100",
      await (async () => {
        const d = await rows(
          `select match_rule, two_digit_prize, two_digit_ticket_count, two_digit_total_paid from lottery_draws
            where org_id = $1`,
          [s11Org],
        );
        const t = await rows(
          `select digit_set, digits_matched from lottery_tickets where org_id = $1`,
          [s11Org],
        );
        const st = await rows(`select two_digit_prize from lottery_settings where org_id = $1`, [
          s11Org,
        ]);
        return (
          d.length === 2 &&
          d.every(
            (r) =>
              r.match_rule === "exact" &&
              r.two_digit_prize === 0 &&
              r.two_digit_ticket_count === null &&
              r.two_digit_total_paid === null,
          ) &&
          t.length === 3 &&
          t.every((r) => r.digit_set === null && r.digits_matched === null) &&
          st.length === 1 &&
          st[0].two_digit_prize === 100
        );
      })(),
    );
    check(
      "47 stage 11 open draw settles with the previous image's SQL",
      await (async () => {
        let ok = false;
        const r = await tx(async () => {
          const done = await prevDrawSettle(s11Org, s11Open);
          await prevTicketSettle(s11Org, s11Open, 7);
          const t = await rows(
            `select status from lottery_tickets where org_id = $1 and draw_id = $2`,
            [s11Org, s11Open],
          );
          ok = done.rowCount === 1 && t.length === 1 && t[0].status === "won";
        }, false);
        return r === null && ok;
      })(),
    );
    check(
      "47 unique digit-set key is (org_id, draw_id, member_id, digit_set)",
      (
        await rows(
          `select pg_get_indexdef(conindid) as d from pg_constraint
            where conname = 'lottery_tickets_org_draw_member_digit_set_key' and contype = 'u'`,
        )
      ).every((r) => r.d.includes("(org_id, draw_id, member_id, digit_set)")) &&
        (
          await rows(
            `select 1 from pg_constraint where conname = 'lottery_tickets_org_draw_member_digit_set_key'`,
          )
        ).length === 1,
    );
    check(
      "47 new constraints are validated",
      (
        await rows(
          `select 1 from pg_constraint where convalidated and conname in (
             'lottery_settings_two_digit_prize_check', 'lottery_draws_match_rule_check',
             'lottery_draws_two_digit_prize_check', 'lottery_draws_two_digit_check',
             'lottery_tickets_status_check', 'lottery_tickets_digit_set_check',
             'lottery_tickets_digits_matched_check', 'lottery_tickets_org_draw_member_digit_set_key')`,
        )
      ).length === 8,
    );
    const anyDraw = async () =>
      (
        await c.query(
          `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, seed_added,
                                      carry_in, commitment, number, salt, match_rule, two_digit_prize)
           values ($1, 9047, '2027-01-01T00:00:00Z', '2027-01-01T03:59:00Z', '2027-01-01T04:00:00Z', 10, 0, 0, $2, 7,
                   $3, 'any_order', 100) returning id`,
          [A.org, Buffer.alloc(32), Buffer.alloc(16)],
        )
      ).rows[0].id;
    check(
      "47 previous-image settle on an any_order draw refused (23514 lottery_draws_any_order_settled)",
      refused(
        await tx(async () => {
          const id = await anyDraw();
          await c.query(
            `update lottery_draws set status = 'settled', jackpot = 10, winning_ticket_count = 0,
               prize_per_ticket = 0, remainder_out = 10, settled_at = now() where org_id = $1 and id = $2`,
            [A.org, id],
          );
        }, false),
        "23514",
        "lottery_draws_any_order_settled",
      ),
    );
    check(
      "47 won_2 accepted from active with digits_matched 2",
      (await tx(async () => {
        const id = await anyDraw();
        const tid = randomUUID();
        const ledgerId = (
          await c.query(
            `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
             values ($1, $2, -10, 'lottery_ticket', $3, 'system', '2000-01-01') returning id`,
            [A.org, m1.id, tid],
          )
        ).rows[0].id;
        await c.query(
          `insert into lottery_tickets (id, org_id, draw_id, member_id, number, digit_set, price_paid, request_id,
                                        ledger_id)
           values ($1, $2, $3, $4, 158, '158', 10, $5, $6)`,
          [tid, A.org, id, m1.id, randomUUID(), ledgerId],
        );
        await c.query(
          `update lottery_tickets set status = 'won_2', digits_matched = 2 where org_id = $1 and id = $2`,
          [A.org, tid],
        );
      }, false)) === null,
    );
    const entered = async (number, set) => {
      const id = await anyDraw();
      const tid = randomUUID();
      const ledgerId = (
        await c.query(
          `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
           values ($1, $2, -10, 'lottery_ticket', $3, 'system', '2000-01-01') returning id`,
          [A.org, m1.id, tid],
        )
      ).rows[0].id;
      await c.query(
        `insert into lottery_tickets (id, org_id, draw_id, member_id, number, digit_set, price_paid, request_id,
                                      ledger_id)
         values ($1, $2, $3, $4, $5, $6, 10, $7, $8)`,
        [tid, A.org, id, m1.id, number, set, randomUUID(), ledgerId],
      );
    };
    check(
      "47 any_order ticket keeps the entered number (581, '158') accepted",
      (await tx(() => entered(581, "158"), false)) === null,
    );
    check(
      "47 digit_set must be the sorted digits of number (581, '581') -> 23514 lottery_tickets_digit_set_check",
      refused(
        await tx(() => entered(581, "581"), false),
        "23514",
        "lottery_tickets_digit_set_check",
      ),
    );
  }

  // 48 lottery interval minutes (SIM-243, SIM-247.1 contract)
  {
    const cols = JSON.stringify(
      (
        await rows(
          `select table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' ||
                  coalesce(column_default, '') as n
             from information_schema.columns
            where table_schema = current_schema() and table_name = 'lottery_settings'
              and column_name in ('draw_interval_minutes', 'schedule_anchor_at')`,
        )
      )
        .map((r) => r.n)
        .sort(),
    );
    check(
      "48 columns and types",
      cols ===
        JSON.stringify(
          [
            "lottery_settings.draw_interval_minutes:integer:NO:240",
            "lottery_settings.schedule_anchor_at:timestamp with time zone:YES:",
          ].sort(),
        ),
    );
    check(
      "48 stage 12 rows backfilled: minutes = hours x 60, anchor null",
      await (async () => {
        for (const [org, hours] of s12Orgs) {
          const r = await rows(
            `select draw_interval_minutes, schedule_anchor_at from lottery_settings where org_id = $1`,
            [org],
          );
          if (
            r.length !== 1 ||
            r[0].draw_interval_minutes !== hours * 60 ||
            r[0].schedule_anchor_at !== null
          )
            return false;
        }
        return true;
      })(),
    );
    check(
      "48 stage 14 NULL-minute rows got 240; a set value kept",
      await (async () => {
        const got = [];
        for (const org of s14Orgs) {
          const r = await rows(
            `select draw_interval_minutes from lottery_settings where org_id = $1`,
            [org],
          );
          got.push(r.length === 1 ? r[0].draw_interval_minutes : null);
        }
        return JSON.stringify(got) === JSON.stringify([240, 240, 90]);
      })(),
    );
    check(
      "48 draw_interval_hours column is gone",
      (
        await rows(
          `select 1 from information_schema.columns
            where table_schema = current_schema() and table_name = 'lottery_settings'
              and column_name = 'draw_interval_hours'`,
        )
      ).length === 0,
    );
    check(
      "48 lottery_settings_interval_check is gone",
      (await rows(`select 1 from pg_constraint where conname = 'lottery_settings_interval_check'`))
        .length === 0,
    );
    check(
      "48 NULL minutes refused (23502)",
      refused(
        await tx(
          q(`insert into lottery_settings (org_id, draw_interval_minutes) values ($1, null)`, [
            randomUUID(),
          ]),
          false,
        ),
        "23502",
        undefined,
      ),
    );
    check(
      "48 lottery_settings_interval_minutes_check is validated",
      (
        await rows(
          `select 1 from pg_constraint where convalidated and conname = 'lottery_settings_interval_minutes_check'`,
        )
      ).length === 1,
    );
  }

  // 49 cookie gifts (SIM-258, PTS-16, D233)
  {
    const b = seedRows(B);
    const [bm1] = b.members;
    const cols = JSON.stringify(
      (
        await rows(
          `select column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '') as n
             from information_schema.columns
            where table_schema = current_schema() and table_name = 'cookie_gifts'`,
        )
      )
        .map((r) => r.n)
        .sort(),
    );
    check(
      "49 cookie_gifts columns and types",
      cols ===
        JSON.stringify(
          [
            "amount:integer:NO:",
            "created_at:timestamp with time zone:NO:now()",
            "from_member_id:uuid:NO:",
            "id:uuid:NO:",
            "message:text:YES:",
            "org_id:uuid:NO:",
            "to_member_id:uuid:NO:",
          ].sort(),
        ),
    );
    const gift = (
      /** @type {{ org?: string, id?: string, from?: string, to?: string, amount?: number, message?: string | null }} */ o = {},
    ) =>
      q(
        `insert into cookie_gifts (org_id, id, from_member_id, to_member_id, amount, message)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          o.org ?? A.org,
          o.id ?? randomUUID(),
          o.from ?? m1.id,
          o.to ?? m2.id,
          o.amount ?? 5,
          o.message === undefined ? null : o.message,
        ],
      );
    check("49 a gift with no message accepted", (await tx(gift(), false)) === null);
    check(
      "49 a gift with a 200-char message accepted",
      (await tx(gift({ message: "x".repeat(200) }), false)) === null,
    );
    check(
      "49 self gift refused (cookie_gifts_not_self_check)",
      refused(await tx(gift({ to: m1.id }), false), "23514", "cookie_gifts_not_self_check"),
    );
    check(
      "49 amount 0 refused (cookie_gifts_amount_check)",
      refused(await tx(gift({ amount: 0 }), false), "23514", "cookie_gifts_amount_check"),
    );
    for (const [label, message] of /** @type {[string, string][]} */ ([
      ["leading space", " x"],
      ["empty", ""],
      ["201 chars", "x".repeat(201)],
    ])) {
      check(
        `49 message ${label} refused (cookie_gifts_message_check)`,
        refused(await tx(gift({ message }), false), "23514", "cookie_gifts_message_check"),
      );
    }
    check(
      "49 duplicate (org, id) refused (cookie_gifts_pkey)",
      refused(
        await tx(async () => {
          const id = randomUUID();
          await gift({ id })();
          await gift({ id })();
        }, false),
        "23505",
        "cookie_gifts_pkey",
      ),
    );
    check(
      "49 a member of another org refused (FK)",
      refused(await tx(gift({ to: bm1.id }), false), "23503", "cookie_gifts_to_member_fkey"),
    );
    check(
      "49 update and delete refused (cookie_gifts_append_only)",
      refused(
        await tx(async () => {
          await gift()();
          await c.query("update cookie_gifts set amount = 9");
        }, false),
        "55000",
        "cookie_gifts_append_only",
      ) &&
        refused(
          await tx(async () => {
            await gift()();
            await c.query("delete from cookie_gifts");
          }, false),
          "55000",
          "cookie_gifts_append_only",
        ),
    );

    const led = async (
      /** @type {string} */ source,
      /** @type {number} */ amount,
      /** @type {string | null} */ reverses = null,
    ) =>
      (
        await c.query(
          `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, earn_month)
           values ($1, $2, $3, $4, $5, $6, 'system', $7, '2000-01-01') returning id`,
          [
            A.org,
            m1.id,
            amount,
            source,
            randomUUID(),
            source === "reversal" ? "why" : null,
            reverses,
          ],
        )
      ).rows[0].id;
    check(
      "49 ledger gift_sent -5 accepted",
      (await tx(async () => void (await led("gift_sent", -5)), false)) === null,
    );
    check(
      "49 ledger gift_sent +5 refused (points_ledger_sign_check)",
      refused(
        await tx(async () => void (await led("gift_sent", 5)), false),
        "23514",
        "points_ledger_sign_check",
      ),
    );
    check(
      "49 ledger gift_received +5 accepted",
      (await tx(async () => void (await led("gift_received", 5)), false)) === null,
    );
    check(
      "49 ledger gift_received -5 refused (points_ledger_sign_check)",
      refused(
        await tx(async () => void (await led("gift_received", -5)), false),
        "23514",
        "points_ledger_sign_check",
      ),
    );
    check(
      "49 reversal of a gift_sent row refused (points_ledger_reversal_rule)",
      refused(
        await tx(async () => {
          const id = await led("gift_sent", -5);
          await led("reversal", 5, id);
        }, false),
        "23514",
        "points_ledger_reversal_rule",
      ),
    );
    check(
      "49 reversal of a gift_received row accepted",
      (await tx(async () => {
        const id = await led("gift_received", 5);
        await led("reversal", -5, id);
      }, false)) === null,
    );

    const ntf = (/** @type {string} */ kind) =>
      q(
        `insert into notifications (org_id, member_id, kind, entity_type, entity_id, payload)
         values ($1, $2, $3, 'points', $4, '{}'::jsonb)`,
        [A.org, m1.id, kind, randomUUID()],
      );
    check(
      "49 gift_received with entity type points accepted; every previous kind still accepted; unknown refused",
      (await tx(async () => {
        for (const k of [
          "gift_received",
          "seat_request_approved",
          "seat_request_rejected",
          "seat_assigned",
          "seat_released",
          "device_transfer_waiting",
          "device_return_confirmed",
          "device_extension_approved",
          "device_extension_rejected",
          "work_seat_request",
          "work_device_return",
          "work_device_extension",
          "device_import_assigned",
          "chat_mention",
          "points_granted",
          "points_reversed",
          "mission_claim_approved",
          "mission_claim_rejected",
          "kudos_received",
          "lottery_result",
        ]) {
          await ntf(k)();
        }
      }, false)) === null &&
        refused(await tx(ntf("gift_other"), false), "23514", "notifications_kind_check"),
    );
  }

  // 50 pet battles (SIM-260)
  {
    const names = (
      await rows(
        `select c.relname || ':' || k.conname as n from pg_constraint k join pg_class c on c.oid = k.conrelid
          where c.relname like 'pet\\_battle%' and k.contype <> 'n'
          union all
         select tablename || ':' || indexname from pg_indexes
          where tablename like 'pet\\_battle%' and indexname like '%\\_idx'
          union all
         select 'pet_battles:' || indexname from pg_indexes where indexname = 'pet_battles_org_room_live_key'`,
      )
    )
      .map((r) => r.n)
      .sort();
    const expected = [
      ...["pkey", "stake_check", "cap_check"].map(
        (n) => `pet_battle_settings:pet_battle_settings_${n}`,
      ),
      ...[
        "pkey",
        "challenger_fkey",
        "opponent_fkey",
        "challenger_pet_fkey",
        "opponent_pet_fkey",
        "open_request_key",
        "accept_request_key",
        "not_self_check",
        "stake_check",
        "status_check",
        "state_check",
        "ended_check",
        "outcome_check",
        "winner_check",
        "org_room_live_key",
        "org_challenger_started_idx",
        "org_opponent_started_idx",
        "org_challenger_opened_idx",
        "org_room_finished_idx",
      ].map((n) => `pet_battles:pet_battles_${n}`),
      ...[
        "pkey",
        "match_fkey",
        "no_check",
        "challenger_move_check",
        "opponent_move_check",
        "damage_check",
        "resolved_check",
      ].map((n) => `pet_battle_rounds:pet_battle_rounds_${n}`),
      ...["pkey", "member_fkey", "match_fkey"].map(
        (n) => `pet_battle_fighters:pet_battle_fighters_${n}`,
      ),
      "pet_battle_fighters:pet_battle_fighters_match_idx",
    ].sort();
    check(
      "50 table, constraint and index names",
      JSON.stringify(names) === JSON.stringify(expected),
    );
    const pet = (
      await rows(`select id from wardrobe_items where org_id = $1 and slot = 'pet' limit 1`, [
        A.org,
      ])
    )[0].id;
    const battle = (
      /** @type {string} */ challenger,
      /** @type {string | null} */ opponent = null,
      roomId = randomUUID(),
    ) =>
      q(
        `insert into pet_battles (org_id, room_id, challenger_id, challenger_pet_id, stake, open_request_id,
           opponent_id, opponent_pet_id, accept_request_id, status, started_at)
         values ($1, $2, $3, $4, 10, gen_random_uuid(), $5::uuid, case when $5::uuid is null then null else $4::uuid end,
           case when $5::uuid is null then null else gen_random_uuid() end,
           case when $5::uuid is null then 'open' else 'running' end,
           case when $5::uuid is null then null else now() end)`,
        [A.org, roomId, challenger, pet, opponent],
      );
    const sameRoom = randomUUID();
    check(
      "50 a second live match in a room refused (pet_battles_org_room_live_key)",
      refused(
        await tx(async () => {
          await battle(m1.id, null, sameRoom)();
          await battle(m3.id, null, sameRoom)();
        }, false),
        "23505",
        "pet_battles_org_room_live_key",
      ),
    );
    check(
      "50 a member in two live matches refused (pet_battle_fighters_pkey)",
      refused(
        await tx(async () => {
          await battle(m1.id, m3.id)();
          await battle(m3.id)();
        }, false),
        "23505",
        "pet_battle_fighters_pkey",
      ),
    );
    check(
      "50 challenger = opponent refused (pet_battles_not_self_check)",
      refused(await tx(battle(m1.id, m1.id), false), "23514", "pet_battles_not_self_check"),
    );
    const led = (
      /** @type {string} */ source,
      /** @type {number} */ amount,
      ref = randomUUID(),
      reverses = null,
    ) =>
      c.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, earn_month)
         values ($1, $2, $3, $4, $5, $6, 'system', $7, '2000-01-01') returning id`,
        [A.org, m1.id, amount, source, ref, source === "reversal" ? "why" : null, reverses],
      );
    for (const [source, amount] of /** @type {[string, number][]} */ ([
      ["battle_stake", -5],
      ["battle_payout", 10],
      ["battle_refund", 5],
    ])) {
      check(
        `50 ledger ${source} ${amount} accepted, the other sign refused`,
        (await tx(async () => void (await led(source, amount)), false)) === null &&
          refused(
            await tx(async () => void (await led(source, -amount)), false),
            "23514",
            "points_ledger_sign_check",
          ),
      );
      const ref = randomUUID();
      check(
        `50 one ${source} per member and match; no reversal`,
        refused(
          await tx(async () => {
            await led(source, amount, ref);
            await led(source, amount, ref);
          }, false),
          "23505",
          "points_ledger_org_member_source_ref_key",
        ) &&
          refused(
            await tx(async () => {
              const id = (await led(source, amount)).rows[0].id;
              await led("reversal", -amount, randomUUID(), id);
            }, false),
            "23514",
            "points_ledger_reversal_rule",
          ),
      );
    }
    for (const [source, amount] of /** @type {[string, number][]} */ ([
      ["event_hold", -5],
      ["event_return", 5],
    ])) {
      check(
        `51 ledger ${source} ${amount} accepted, the other sign refused`,
        (await tx(async () => void (await led(source, amount)), false)) === null &&
          refused(
            await tx(async () => void (await led(source, -amount)), false),
            "23514",
            "points_ledger_sign_check",
          ),
      );
      const ref = randomUUID();
      check(
        `51 one ${source} per member and hold; no reversal`,
        refused(
          await tx(async () => {
            await led(source, amount, ref);
            await led(source, amount, ref);
          }, false),
          "23505",
          "points_ledger_org_member_source_ref_key",
        ) &&
          refused(
            await tx(async () => {
              const id = (await led(source, amount)).rows[0].id;
              await led("reversal", -amount, randomUUID(), id);
            }, false),
            "23514",
            "points_ledger_reversal_rule",
          ),
      );
    }
  }

  // 52 xì dách (SIM-280)
  {
    const names = (
      await rows(
        `select c.relname || ':' || k.conname as n from pg_constraint k join pg_class c on c.oid = k.conrelid
          where c.relname like 'xidach\\_%' and k.contype <> 'n'
          union all
         select tablename || ':' || indexname from pg_indexes
          where tablename like 'xidach\\_%' and (indexname like '%\\_idx' or indexname like '%\\_live\\_key')`,
      )
    )
      .map((r) => r.n)
      .sort();
    const expected = Object.entries({
      xidach_settings: ["pkey"],
      xidach_rounds: [
        "pkey",
        "banker_fkey",
        "request_key",
        "range_check",
        "bank_check",
        "bet_total_check",
        "deck_check",
        "banker_cards_check",
        "state_check",
        "live_check",
        "org_room_live_key",
        "org_banker_opened_idx",
        "org_room_finished_idx",
      ],
      xidach_hands: [
        "pkey",
        "round_fkey",
        "member_fkey",
        "round_seat_key",
        "round_member_key",
        "request_key",
        "seat_check",
        "bet_check",
        "cards_check",
        "result_check",
      ],
      xidach_participants: ["pkey", "member_fkey", "round_fkey", "round_idx"],
    })
      .flatMap(([table, ns]) => ns.map((n) => `${table}:${table}_${n}`))
      .sort();
    check(
      "52 table, constraint and index names",
      JSON.stringify(names) === JSON.stringify(expected),
    );
    const round = (/** @type {string} */ banker, roomId = randomUUID(), id = randomUUID()) =>
      q(
        `insert into xidach_rounds (id, org_id, room_id, banker_id, min_bet, max_bet, bank, deadline_at, request_id)
         values ($1, $2, $3, $4, 10, 50, 100, now(), gen_random_uuid())`,
        [id, A.org, roomId, banker],
      );
    const hand = (/** @type {string} */ roundId, /** @type {string} */ member) =>
      q(
        `insert into xidach_hands (org_id, round_id, member_id, seat, bet, request_id)
         values ($1, $2, $3, 1, 10, gen_random_uuid())`,
        [A.org, roundId, member],
      );
    const sameRoom = randomUUID();
    check(
      "52 a second live round in a room refused (xidach_rounds_org_room_live_key)",
      refused(
        await tx(async () => {
          await round(m1.id, sameRoom)();
          await round(m3.id, sameRoom)();
        }, false),
        "23505",
        "xidach_rounds_org_room_live_key",
      ),
    );
    check(
      "52 a member in two live rounds refused, as banker and as player (xidach_participants_pkey)",
      refused(
        await tx(async () => {
          await round(m1.id)();
          await round(m1.id)();
        }, false),
        "23505",
        "xidach_participants_pkey",
      ) &&
        refused(
          await tx(async () => {
            const id = randomUUID();
            await round(m1.id, randomUUID(), id)();
            await hand(id, m3.id)();
            await round(m3.id)();
          }, false),
          "23505",
          "xidach_participants_pkey",
        ),
    );
    check(
      "52 a set deck never changes (xidach_rounds_fixed)",
      refused(
        await tx(async () => {
          const id = randomUUID();
          await round(m1.id, randomUUID(), id)();
          await hand(id, m3.id)();
          const deck = `'{AS,2S,3S,4S,5S,6S,7S,8S,9S,10S,JS,QS,KS,AH,2H,3H,4H,5H,6H,7H,8H,9H,10H,JH,QH,KH,AD,2D,3D,4D,5D,6D,7D,8D,9D,10D,JD,QD,KD,AC,2C,3C,4C,5C,6C,7C,8C,9C,10C,JC,QC,KC}'::text[]`;
          await c.query(
            `update xidach_rounds set status = 'players', deck = ${deck}, dealt_at = now(),
               banker_cards = '{AS,2S}' where id = $1`,
            [id],
          );
          await c.query(`update xidach_rounds set deck = deck[2:52] || deck[1:1] where id = $1`, [
            id,
          ]);
        }, false),
        "55000",
        "xidach_rounds_fixed",
      ),
    );
    const led = (
      /** @type {string} */ source,
      /** @type {number} */ amount,
      ref = randomUUID(),
      reverses = null,
    ) =>
      c.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, earn_month)
         values ($1, $2, $3, $4, $5, $6, 'system', $7, '2000-01-01') returning id`,
        [A.org, m1.id, amount, source, ref, source === "reversal" ? "why" : null, reverses],
      );
    for (const [source, amount] of /** @type {[string, number][]} */ ([
      ["xidach_hold", -5],
      ["xidach_return", 5],
    ])) {
      check(
        `52 ledger ${source} ${amount} accepted, the other sign refused`,
        (await tx(async () => void (await led(source, amount)), false)) === null &&
          refused(
            await tx(async () => void (await led(source, -amount)), false),
            "23514",
            "points_ledger_sign_check",
          ),
      );
      const ref = randomUUID();
      check(
        `52 one ${source} per member and reference; no reversal`,
        refused(
          await tx(async () => {
            await led(source, amount, ref);
            await led(source, amount, ref);
          }, false),
          "23505",
          "points_ledger_org_member_source_ref_key",
        ) &&
          refused(
            await tx(async () => {
              const id = (await led(source, amount)).rows[0].id;
              await led("reversal", -amount, randomUUID(), id);
            }, false),
            "23514",
            "points_ledger_reversal_rule",
          ),
      );
    }
  }

  // 53 tug-of-war (SIM-290)
  {
    const names = (
      await rows(
        `select c.relname || ':' || k.conname as n from pg_constraint k join pg_class c on c.oid = k.conrelid
          where c.relname like 'tug\\_%' and k.contype <> 'n'
          union all
         select tablename || ':' || indexname from pg_indexes
          where tablename like 'tug\\_%'
            and (indexname like '%\\_idx' or indexname like '%\\_live\\_key' or indexname like '%\\_paid\\_key')`,
      )
    )
      .map((r) => r.n)
      .sort();
    const expected = Object.entries({
      tug_settings: ["pkey"],
      tug_plays: [
        "pkey",
        "member_fkey",
        "request_key",
        "tile_check",
        "opponent_check",
        "week_check",
        "amounts_check",
        "setup_check",
        "times_check",
        "state_check",
        "result_check",
        "paid_check",
        "input_check",
        "org_member_live_key",
        "org_member_week_paid_key",
        "org_room_running_idx",
        "org_room_won_idx",
      ],
    })
      .flatMap(([table, ns]) => ns.map((n) => `${table}:${table}_${n}`))
      .sort();
    check(
      "53 table, constraint and index names",
      JSON.stringify(names) === JSON.stringify(expected),
    );
    const play = (/** @type {string} */ member, id = randomUUID()) =>
      c.query(
        `insert into tug_plays (id, org_id, room_id, tile_x, tile_y, member_id, opponent, week, fee, reward,
           rules_version, seed, request_id, match_ends_at, result_until)
         values ($1, $2, gen_random_uuid(), 1, 1, $3, 1,
           date_trunc('week', now() at time zone 'Asia/Ho_Chi_Minh')::date, 50, 50, 1, 1, gen_random_uuid(),
           now() + interval '18 seconds', now() + interval '138 seconds')`,
        [id, A.org, member],
      );
    const win = (/** @type {string} */ id) =>
      c.query(
        `update tug_plays set status = 'won', reward_paid = true, hold = false, input = '{1,2}', ended_at = now()
          where id = $1`,
        [id],
      );
    check(
      "53 a second running play of one member refused (tug_plays_org_member_live_key)",
      refused(
        await tx(async () => {
          await play(m1.id);
          await play(m1.id);
        }, false),
        "23505",
        "tug_plays_org_member_live_key",
      ),
    );
    check(
      "53 a second paid win per member, week and opponent refused (tug_plays_org_member_week_paid_key)",
      refused(
        await tx(async () => {
          for (let i = 0; i < 2; i++) {
            const id = randomUUID();
            await play(m1.id, id);
            await win(id);
          }
        }, false),
        "23505",
        "tug_plays_org_member_week_paid_key",
      ),
    );
    check(
      "53 the setup of a play never changes (tug_plays_fixed)",
      refused(
        await tx(async () => {
          const id = randomUUID();
          await play(m1.id, id);
          await c.query(`update tug_plays set fee = 1 where id = $1`, [id]);
        }, false),
        "55000",
        "tug_plays_fixed",
      ),
    );
    const led = (
      /** @type {string} */ source,
      /** @type {number} */ amount,
      ref = randomUUID(),
      reverses = null,
    ) =>
      c.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, earn_month)
         values ($1, $2, $3, $4, $5, $6, 'system', $7, '2000-01-01') returning id`,
        [A.org, m1.id, amount, source, ref, source === "reversal" ? "why" : null, reverses],
      );
    for (const [source, amount] of /** @type {[string, number][]} */ ([
      ["tug_play", -50],
      ["tug_reward", 100],
    ])) {
      check(
        `53 ledger ${source} ${amount} accepted, the other sign refused`,
        (await tx(async () => void (await led(source, amount)), false)) === null &&
          refused(
            await tx(async () => void (await led(source, -amount)), false),
            "23514",
            "points_ledger_sign_check",
          ),
      );
      const ref = randomUUID();
      check(
        `53 one ${source} per member and play; no reversal`,
        refused(
          await tx(async () => {
            await led(source, amount, ref);
            await led(source, amount, ref);
          }, false),
          "23505",
          "points_ledger_org_member_source_ref_key",
        ) &&
          refused(
            await tx(async () => {
              const id = (await led(source, amount)).rows[0].id;
              await led("reversal", -amount, randomUUID(), id);
            }, false),
            "23514",
            "points_ledger_reversal_rule",
          ),
      );
    }
  }

  // 54 chat mute (SIM-309, SIM-311)
  {
    const names = (
      await rows(
        `select c.relname || ':' || k.conname as n from pg_constraint k join pg_class c on c.oid = k.conrelid
          where c.relname like 'chat\\_mute%' and k.contype <> 'n'
          union all
         select tablename || ':' || indexname from pg_indexes
          where tablename like 'chat\\_mute%' and (indexname like '%\\_idx' or indexname like '%\\_open\\_key')`,
      )
    )
      .map((r) => r.n)
      .sort();
    const expected = Object.entries({
      chat_mute_vote: [
        "pkey",
        "target_key",
        "room_fkey",
        "target_fkey",
        "starter_fkey",
        "not_self_check",
        "length_check",
        "outcome_check",
        "open_key",
        "recent_idx",
      ],
      chat_mute_agree: ["pkey", "vote_fkey", "member_fkey", "not_self_check"],
      chat_mute: ["pkey", "member_fkey", "length_check"],
      chat_mute_decline: ["pkey", "vote_fkey", "member_fkey", "not_self_check"],
    })
      .flatMap(([table, ns]) => ns.map((n) => `${table}:${table}_${n}`))
      .sort();
    check(
      "54 table, constraint and index names",
      JSON.stringify(names) === JSON.stringify(expected),
    );
    const otherMember = seedRows(B).members[0].id;
    const otherRoom = seedRows(B).uid("5", 1);
    const vote = (
      { id = randomUUID(), room = roomA, target = m1.id, starter = m2.id } = {},
      length = "60 seconds",
      outcome = /** @type {string | null} */ (null),
    ) =>
      c.query(
        `insert into chat_mute_vote (id, org_id, room_id, target_id, started_by, created_at, ends_at, outcome)
         values ($1, $2, $3, $4, $5, now(), now() + $6::interval, $7)`,
        [id, A.org, room, target, starter, length, outcome],
      );
    const agreement = (
      /** @type {string} */ voteId,
      /** @type {string} */ member,
      /** @type {string} */ target = m1.id,
    ) =>
      c.query(
        `insert into chat_mute_agree (org_id, vote_id, target_id, member_id, created_at)
         values ($1, $2, $3, $4, now())`,
        [A.org, voteId, target, member],
      );
    const decline = (
      /** @type {string} */ voteId,
      /** @type {string} */ member,
      /** @type {string} */ target = m1.id,
    ) =>
      c.query(
        `insert into chat_mute_decline (org_id, vote_id, target_id, member_id, created_at)
         values ($1, $2, $3, $4, now())`,
        [A.org, voteId, target, member],
      );
    const muted = (/** @type {string} */ member, length = "15 minutes") =>
      c.query(
        `insert into chat_mute (org_id, member_id, room_id, vote_id, started_at, ends_at)
         values ($1, $2, gen_random_uuid(), gen_random_uuid(), now(), now() + $3::interval)`,
        [A.org, member, length],
      );
    const refuses = async (
      /** @type {string} */ step,
      /** @type {() => Promise<unknown>} */ fn,
      /** @type {string} */ code,
      /** @type {string} */ constraint,
    ) =>
      check(
        `54 ${step} (${constraint})`,
        refused(await tx(async () => void (await fn()), false), code, constraint),
      );
    await refuses(
      "a vote about oneself refused",
      () => vote({ starter: m1.id }),
      "23514",
      "chat_mute_vote_not_self_check",
    );
    await refuses(
      "a vote of another length refused",
      () => vote({}, "61 seconds"),
      "23514",
      "chat_mute_vote_length_check",
    );
    await refuses(
      "an unknown outcome refused",
      () => vote({}, "60 seconds", "open"),
      "23514",
      "chat_mute_vote_outcome_check",
    );
    await refuses(
      "a second open vote per room and person refused",
      async () => {
        await vote();
        await vote({ starter: m3.id });
      },
      "23505",
      "chat_mute_vote_open_key",
    );
    check(
      "54 a closed vote allows another",
      (await tx(async () => {
        await vote({}, "60 seconds", "lapsed");
        await vote();
      }, false)) === null,
    );
    await refuses(
      "another org's room refused",
      () => vote({ room: otherRoom }),
      "23503",
      "chat_mute_vote_room_fkey",
    );
    await refuses(
      "another org's target refused",
      () => vote({ target: otherMember }),
      "23503",
      "chat_mute_vote_target_fkey",
    );
    await refuses(
      "another org's starter refused",
      () => vote({ starter: otherMember }),
      "23503",
      "chat_mute_vote_starter_fkey",
    );
    const withVote = (/** @type {(id: string) => Promise<unknown>} */ fn) => async () => {
      const id = randomUUID();
      await vote({ id });
      await fn(id);
    };
    await refuses(
      "a second agreement of one member refused",
      withVote(async (id) => {
        await agreement(id, m2.id);
        await agreement(id, m2.id);
      }),
      "23505",
      "chat_mute_agree_pkey",
    );
    await refuses(
      "the target's own agreement refused",
      withVote((id) => agreement(id, m1.id)),
      "23514",
      "chat_mute_agree_not_self_check",
    );
    await refuses(
      "an agreement naming another target refused",
      withVote((id) => agreement(id, m3.id, m2.id)),
      "23503",
      "chat_mute_agree_vote_fkey",
    );
    await refuses(
      "another org's voter refused",
      withVote((id) => agreement(id, otherMember)),
      "23503",
      "chat_mute_agree_member_fkey",
    );
    check(
      "54 deleting a vote deletes its agreements",
      (await tx(async () => {
        const id = randomUUID();
        await vote({ id });
        await agreement(id, m2.id);
        await c.query("delete from chat_mute_vote where id = $1", [id]);
        const left = await rows("select 1 from chat_mute_agree where vote_id = $1", [id]);
        if (left.length > 0) throw new Error("agreements left");
      }, false)) === null,
    );
    await refuses(
      "a second decline of one member refused",
      withVote(async (id) => {
        await decline(id, m2.id);
        await decline(id, m2.id);
      }),
      "23505",
      "chat_mute_decline_pkey",
    );
    await refuses(
      "the target's own decline refused",
      withVote((id) => decline(id, m1.id)),
      "23514",
      "chat_mute_decline_not_self_check",
    );
    await refuses(
      "a decline naming another target refused",
      withVote((id) => decline(id, m3.id, m2.id)),
      "23503",
      "chat_mute_decline_vote_fkey",
    );
    await refuses(
      "another org's decliner refused",
      withVote((id) => decline(id, otherMember)),
      "23503",
      "chat_mute_decline_member_fkey",
    );
    check(
      "54 deleting a vote deletes its declines",
      (await tx(async () => {
        const id = randomUUID();
        await vote({ id });
        await decline(id, m2.id);
        await c.query("delete from chat_mute_vote where id = $1", [id]);
        const left = await rows("select 1 from chat_mute_decline where vote_id = $1", [id]);
        if (left.length > 0) throw new Error("declines left");
      }, false)) === null,
    );
    await refuses(
      "a mute of another length refused",
      () => muted(m1.id, "16 minutes"),
      "23514",
      "chat_mute_length_check",
    );
    await refuses(
      "a second mute of one member refused",
      async () => {
        await muted(m1.id);
        await muted(m1.id);
      },
      "23505",
      "chat_mute_pkey",
    );
    await refuses(
      "another org's muted member refused",
      () => muted(otherMember),
      "23503",
      "chat_mute_member_fkey",
    );
  }

  // extras
  const reqIns = q(
    `insert into seat_requests (org_id, seat_id, subject_id, created_by_id) values ($1, $2, $3, $3)`,
    [A.org, freeSeatA, m3.id],
  );
  check(
    "x duplicate pending request refused (23505)",
    refused(await tx(reqIns), "23505", "seat_requests_one_pending_idx"),
  );
  check(
    "x new pending request allowed after the old one is rejected",
    (await tx(async () => {
      await c.query(
        `update seat_requests set status = 'rejected', decided_at = now() where seat_id = $1 and subject_id = $2`,
        [freeSeatA, m3.id],
      );
      await reqIns();
    }, false)) === null,
  );
  check(
    "x audit_log update refused (55000)",
    refused(await tx(q(`update audit_log set action = 'x'`)), "55000", undefined),
  );
  check(
    "x audit_log delete refused (55000)",
    refused(await tx(q(`delete from audit_log`)), "55000", undefined),
  );
  check(
    "x audit_log truncate refused (55000)",
    refused(await tx(q(`truncate audit_log`)), "55000", undefined),
  );
  check(
    "x upper-case MAC refused (23514)",
    refused(
      await tx(newDevice("T-MAC", m1.id, null, "secondary", "AA:BB:CC:DD:EE:FF")),
      "23514",
      "devices_mac_check",
    ),
  );
  await c.end();
} finally {
  if (stageDir) await rm(stageDir, { recursive: true, force: true }).catch(() => {});
  await admin.query(`drop database if exists ${dbName} with (force)`).catch(() => {});
  await admin.end().catch(() => {});
}

if (failed) process.exit(1);
console.log("schema check ok");
