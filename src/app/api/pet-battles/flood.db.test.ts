import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { createMemberGate } from "@/server/members/gate";
import { assertTestDb, testPool, waitForLockWait } from "@/test/db/fixtures";
import { addFighter, battleWorld, counts, type Fighter, type World } from "@/test/db/pet-battle";
import { POST as OPEN } from "./route";

// SIM-274: one member's parallel battle writes, through the real route handlers.

const ISSUER = "https://api.mmlabs.online";

let pool: pg.Pool;
const before = {
  auth: globalThis.__simapAuth,
  pool: globalThis.__simapPool,
  positions: globalThis.__simapPositions,
};
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
  vi.stubEnv("DATABASE_URL", inject("simapTestDbUrl"));
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapPool = pool;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = before.auth;
  globalThis.__simapPool = before.pool;
  globalThis.__simapPositions = before.positions;
  await pool.end();
});

/** The app's handlers see this world: the bearer token is the `sub`, the org is the world's. */
async function world(): Promise<World> {
  const w = await battleWorld(pool);
  globalThis.__simapPositions = w.deps;
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async (authorization: string | null) => ({
          ok: true,
          identity: {
            sub: authorization!.slice("Bearer ".length),
            email: "a@example.com",
            org: w.orgId,
            orgRoles: ["simap:user"],
          },
        }),
      },
      memberGate: createMemberGate(() => pool),
      log: () => {},
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
  return w;
}

const open = (f: Fighter, requestId: string = randomUUID()) =>
  OPEN(
    new Request("http://x/api/pet-battles", {
      method: "POST",
      headers: { authorization: `Bearer ${f.sub}`, "content-type": "application/json" },
      body: JSON.stringify({ requestId, roomId: f.w.room, stake: 10 }),
    }),
    { params: Promise.resolve({}) },
  );

/** Holds the member's row on a connection outside the app's pool, so the app keeps all of its connections. */
async function holdMember(f: Fighter) {
  const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
  await holder.connect();
  await holder.query("begin");
  await holder.query("select 1 from members where id = $1 for update", [f.id]);
  let held = true;
  return async () => {
    if (!held) return;
    held = false;
    await holder.query("rollback");
    await holder.end();
  };
}

async function lockWaiters(): Promise<number> {
  const { rows } = await pool.query(
    `select count(*)::int as n from pg_stat_activity
     where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`,
  );
  return rows[0].n;
}

describe("pet battle floods (db)", () => {
  it("one member's flood holds one connection; another member is answered", async () => {
    const w = await world();
    const flooder = await addFighter(w);
    const other = await addFighter(w);
    const release = await holdMember(flooder);
    const settled: Response[] = [];
    let sent: Promise<Response>[] = [];
    try {
      sent = Array.from({ length: 8 }, () =>
        open(flooder).then((r) => {
          settled.push(r);
          return r;
        }),
      );
      // 1 runs and 4 wait, so 3 are refused while the lock is still held.
      await expect.poll(() => settled.length, { timeout: 2000 }).toBe(3);
      expect(settled.map((r) => r.status)).toEqual([429, 429, 429]);
      expect(await settled[0]!.clone().json()).toEqual({
        error: { code: "too_many_battle_requests" },
      });
      expect(await waitForLockWait(pool, 2000)).toBe(true);
      expect(await lockWaiters()).toBe(1);
      expect((await open(other)).status).toBe(201);
      expect((await counts(w)).matches).toBe(1);
    } finally {
      await release();
      await Promise.all(sent);
    }
    const rest = (await Promise.all(sent)).map((r) => r.status);
    expect(rest.filter((s) => s === 429)).toHaveLength(3);
    expect((await counts(w)).matches).toBe(1);
  });

  it("double press and re-send wait, none is refused", async () => {
    const w = await world();
    const f = await addFighter(w);
    const requestId = randomUUID();
    const release = await holdMember(f);
    let sent: Promise<Response>[] = [];
    try {
      sent = [open(f, requestId), open(f, requestId), open(f, requestId)];
      expect(await waitForLockWait(pool, 2000)).toBe(true);
    } finally {
      await release();
      await Promise.all(sent);
    }
    expect((await Promise.all(sent)).map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect((await counts(w)).matches).toBe(1);
  });
});
