import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import {
  countWaitingForCreator,
  listMyClaims,
  listOpenMissions,
  listPendingClaims,
  readMission,
} from "./missions-sql";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

async function expectRefused(p: Promise<unknown>, code: string, constraint: string) {
  const e = await p.then(
    () => null,
    (err) => err as { code?: string; constraint?: string },
  );
  expect(e, "statement was accepted").not.toBeNull();
  expect(e!.code).toBe(code);
  expect(e!.constraint).toBe(constraint);
}

type M = {
  orgId: string;
  createdBy: string;
  title?: string;
  description?: string;
  link?: string | null;
  reward?: number;
  max?: number | null;
  due?: string | null;
  status?: string;
  closedAt?: string | null;
  createdAt?: string;
};
async function insertMission(m: M): Promise<string> {
  const status = m.status ?? "open";
  const { rows } = await pool.query(
    `insert into missions (org_id, title, description, link, reward_points, max_claimants, due_date, status,
       created_by, closed_at, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, coalesce($11::timestamptz, now())) returning id`,
    [
      m.orgId,
      m.title ?? "Survey",
      m.description ?? "",
      m.link ?? null,
      m.reward ?? 5,
      m.max ?? null,
      m.due ?? null,
      status,
      m.createdBy,
      m.closedAt === undefined ? (status === "closed" ? new Date() : null) : m.closedAt,
      m.createdAt ?? null,
    ],
  );
  return rows[0].id;
}

type C = {
  orgId: string;
  missionId: string;
  memberId: string;
  status?: string;
  note?: string | null;
  decidedBy?: string | null;
  decidedAt?: string | null;
  createdAt?: string;
};
async function insertClaim(c: C): Promise<string> {
  const status = c.status ?? "pending";
  const decided = status === "approved" || status === "rejected";
  const { rows } = await pool.query(
    `insert into mission_claims (org_id, mission_id, member_id, status, note, decided_by, decided_at, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::timestamptz, now())) returning id`,
    [
      c.orgId,
      c.missionId,
      c.memberId,
      status,
      c.note ?? null,
      c.decidedBy ?? null,
      c.decidedAt === undefined ? (decided ? new Date() : null) : c.decidedAt,
      c.createdAt ?? null,
    ],
  );
  return rows[0].id;
}

async function fresh() {
  const { orgId, scope } = newOrg();
  const creator = await addMember(pool, orgId);
  const member = await addMember(pool, orgId);
  return { orgId, scope, creator, member };
}

describe("missions constraints (db)", () => {
  it("title 1-100, trimmed, diacritics counted as characters", async () => {
    const { orgId, creator } = await fresh();
    for (const title of ["", "x".repeat(101), " padded"]) {
      await expectRefused(
        insertMission({ orgId, createdBy: creator, title }),
        "23514",
        "missions_title_check",
      );
    }
    const vn = "Khảo sát " + "ế".repeat(91);
    expect([...vn].length).toBe(100);
    await insertMission({ orgId, createdBy: creator, title: vn });
  });

  it("description <= 1,000", async () => {
    const { orgId, creator } = await fresh();
    await expectRefused(
      insertMission({ orgId, createdBy: creator, description: "x".repeat(1001) }),
      "23514",
      "missions_description_check",
    );
    await insertMission({ orgId, createdBy: creator, description: "x".repeat(1000) });
    await insertMission({ orgId, createdBy: creator, description: "" });
  });

  it("link is https only", async () => {
    const { orgId, creator } = await fresh();
    for (const link of [
      "http://x",
      "https://",
      "https://a b",
      "javascript:alert(1)",
      "https://" + "x".repeat(2041),
    ]) {
      await expectRefused(
        insertMission({ orgId, createdBy: creator, link }),
        "23514",
        "missions_link_check",
      );
    }
    await insertMission({ orgId, createdBy: creator, link: null });
    await insertMission({ orgId, createdBy: creator, link: "https://forms.example/x?y=1" });
  });

  it("reward 1-1000", async () => {
    const { orgId, creator } = await fresh();
    for (const reward of [0, 1001]) {
      await expectRefused(
        insertMission({ orgId, createdBy: creator, reward }),
        "23514",
        "missions_reward_check",
      );
    }
    await insertMission({ orgId, createdBy: creator, reward: 1 });
    await insertMission({ orgId, createdBy: creator, reward: 1000 });
  });

  it("max claimants >= 1 when set", async () => {
    const { orgId, creator } = await fresh();
    await expectRefused(
      insertMission({ orgId, createdBy: creator, max: 0 }),
      "23514",
      "missions_max_claimants_check",
    );
    await insertMission({ orgId, createdBy: creator, max: null });
    await insertMission({ orgId, createdBy: creator, max: 1 });
  });

  it("status open / closed only", async () => {
    const { orgId, creator } = await fresh();
    await expectRefused(
      insertMission({ orgId, createdBy: creator, status: "draft", closedAt: null }),
      "23514",
      "missions_status_check",
    );
  });

  it("closed_at is set exactly when closed", async () => {
    const { orgId, creator } = await fresh();
    await expectRefused(
      insertMission({ orgId, createdBy: creator, status: "closed", closedAt: null }),
      "23514",
      "missions_closed_check",
    );
    await expectRefused(
      insertMission({
        orgId,
        createdBy: creator,
        status: "open",
        closedAt: new Date().toISOString(),
      }),
      "23514",
      "missions_closed_check",
    );
  });
});

describe("mission_claims constraints (db)", () => {
  it("status values", async () => {
    const { orgId, creator, member } = await fresh();
    const missionId = await insertMission({ orgId, createdBy: creator });
    await expectRefused(
      insertClaim({ orgId, missionId, memberId: member, status: "done" }),
      "23514",
      "mission_claims_status_check",
    );
  });

  it("note 1-200, trimmed", async () => {
    const { orgId, creator, member } = await fresh();
    const m1 = await insertMission({ orgId, createdBy: creator });
    for (const note of ["", " x", "x".repeat(201)]) {
      await expectRefused(
        insertClaim({ orgId, missionId: m1, memberId: member, note }),
        "23514",
        "mission_claims_note_check",
      );
    }
    await insertClaim({ orgId, missionId: m1, memberId: member, note: null });
    const m2 = await insertMission({ orgId, createdBy: creator });
    await insertClaim({ orgId, missionId: m2, memberId: member, note: "x".repeat(200) });
  });

  it("a decided claim has decided_at, others have none", async () => {
    const { orgId, creator, member } = await fresh();
    const mid = await insertMission({ orgId, createdBy: creator });
    const bad: Partial<C>[] = [
      { status: "approved", decidedAt: null },
      { status: "pending", decidedAt: new Date().toISOString() },
      { status: "withdrawn", decidedBy: creator, decidedAt: null },
    ];
    for (const b of bad) {
      await expectRefused(
        insertClaim({ orgId, missionId: mid, memberId: member, ...b }),
        "23514",
        "mission_claims_decided_check",
      );
    }
    await insertClaim({
      orgId,
      missionId: mid,
      memberId: member,
      status: "approved",
      decidedBy: null,
      decidedAt: new Date().toISOString(),
    });
  });

  it("one claim per (org, mission, member), withdrawn included", async () => {
    const { orgId, creator, member } = await fresh();
    const mid = await insertMission({ orgId, createdBy: creator });
    await insertClaim({ orgId, missionId: mid, memberId: member, status: "withdrawn" });
    await expectRefused(
      insertClaim({ orgId, missionId: mid, memberId: member }),
      "23505",
      "mission_claims_org_mission_member_key",
    );
    await insertClaim({
      orgId,
      missionId: await insertMission({ orgId, createdBy: creator }),
      memberId: member,
    });
  });
});

describe("cross-org references (db)", () => {
  it("every foreign key includes org_id", async () => {
    const a = await fresh();
    const b = await fresh();
    const missionA = await insertMission({ orgId: a.orgId, createdBy: a.creator });
    const missionB = await insertMission({ orgId: b.orgId, createdBy: b.creator });
    await expectRefused(
      insertMission({ orgId: a.orgId, createdBy: b.creator }),
      "23503",
      "missions_created_by_fkey",
    );
    await expectRefused(
      insertClaim({ orgId: a.orgId, missionId: missionB, memberId: a.member }),
      "23503",
      "mission_claims_mission_fkey",
    );
    await expectRefused(
      insertClaim({ orgId: a.orgId, missionId: missionA, memberId: b.member }),
      "23503",
      "mission_claims_member_fkey",
    );
    await expectRefused(
      insertClaim({
        orgId: a.orgId,
        missionId: missionA,
        memberId: a.member,
        status: "approved",
        decidedBy: b.creator,
      }),
      "23503",
      "mission_claims_decided_by_fkey",
    );
  });
});

describe("mission read helpers (db)", () => {
  it("listOpenMissions: open only, newest first, keyset, myClaim, taken count, accepts claims", async () => {
    const { orgId, scope, creator, member } = await fresh();
    const other = await fresh();
    await insertMission({ orgId: other.orgId, createdBy: other.creator, title: "Other org" });
    await insertMission({ orgId, createdBy: creator, title: "Closed", status: "closed" });
    const m1 = await insertMission({
      orgId,
      createdBy: creator,
      title: "M1",
      createdAt: "2026-12-01T00:00:00Z",
    });
    const m2 = await insertMission({
      orgId,
      createdBy: creator,
      title: "M2",
      createdAt: "2026-12-02T00:00:00Z",
      max: 1,
    });
    const m3 = await insertMission({
      orgId,
      createdBy: creator,
      title: "M3",
      createdAt: "2026-12-03T00:00:00Z",
    });
    const claim = await insertClaim({ orgId, missionId: m1, memberId: member });
    await insertClaim({ orgId, missionId: m2, memberId: creator, status: "pending" });
    await insertClaim({ orgId, missionId: m3, memberId: member, status: "rejected" });
    await insertClaim({ orgId, missionId: m3, memberId: creator, status: "withdrawn" });
    await insertClaim({
      orgId,
      missionId: m1,
      memberId: creator,
      status: "approved",
      decidedBy: creator,
    });

    const p1 = await listOpenMissions(pool, scope, member, { limit: 2, before: null });
    expect(p1.items.map((i) => i.title)).toEqual(["M3", "M2"]);
    expect(p1.nextCursor).toBe(m2);
    const p2 = await listOpenMissions(pool, scope, member, { limit: 2, before: p1.nextCursor });
    expect(p2.items.map((i) => i.title)).toEqual(["M1"]);
    expect(p2.nextCursor).toBeNull();
    expect(p2.items[0].myClaim).toEqual({ id: claim, status: "pending" });
    expect(p2.items[0].createdBy).toEqual({ id: creator, displayName: "Test Member" });
    const byTitle = Object.fromEntries(p1.items.map((i) => [i.title, i]));
    expect(byTitle.M3.myClaim?.status).toBe("rejected");
    expect(byTitle.M3.takenCount).toBe(0);
    expect(p2.items[0].takenCount).toBe(2); // pending + approved
    expect(byTitle.M3.acceptsClaims).toBe(true);
    expect(byTitle.M2.takenCount).toBe(1);
    expect(byTitle.M2.acceptsClaims).toBe(false);
    expect(byTitle.M2.myClaim).toBeNull();

    const none = await listOpenMissions(pool, scope, null, { limit: 10, before: null });
    expect(none.items).toHaveLength(3);
    expect(none.items.every((i) => i.myClaim === null)).toBe(true);
  });

  it("listOpenMissions: paging survives the cursor mission closing", async () => {
    const { orgId, scope, creator, member } = await fresh();
    const m1 = await insertMission({
      orgId,
      createdBy: creator,
      title: "M1",
      createdAt: "2026-12-01T00:00:00Z",
    });
    await insertMission({
      orgId,
      createdBy: creator,
      title: "M2",
      createdAt: "2026-12-02T00:00:00Z",
    });
    const m3 = await insertMission({
      orgId,
      createdBy: creator,
      title: "M3",
      createdAt: "2026-12-03T00:00:00Z",
    });
    const p1 = await listOpenMissions(pool, scope, member, { limit: 2, before: null });
    expect(p1.items.map((i) => i.title)).toEqual(["M3", "M2"]);
    await pool.query(`update missions set status = 'closed', closed_at = now() where id = $1`, [
      p1.nextCursor,
    ]);
    const p2 = await listOpenMissions(pool, scope, member, { limit: 2, before: p1.nextCursor });
    expect(p2.items.map((i) => i.title)).toEqual(["M1"]);
    void m1;
    void m3;
  });

  it("acceptsClaims uses the UTC+7 date, due day inclusive", async () => {
    const { orgId, scope, creator } = await fresh();
    await insertMission({ orgId, createdBy: creator, due: "2026-12-09" });
    const at = async (iso: string) =>
      (await listOpenMissions(pool, scope, null, { limit: 5, before: null }, new Date(iso)))
        .items[0].acceptsClaims;
    expect(await at("2026-12-09T16:59:59Z")).toBe(true);
    expect(await at("2026-12-09T17:00:00Z")).toBe(false);
  });

  it("readMission: a closed mission is returned, another org's id is null", async () => {
    const { orgId, scope, creator } = await fresh();
    const other = await fresh();
    const closed = await insertMission({ orgId, createdBy: creator, status: "closed" });
    const foreign = await insertMission({ orgId: other.orgId, createdBy: other.creator });
    const m = await readMission(pool, scope, closed);
    expect(m?.status).toBe("closed");
    expect(m?.acceptsClaims).toBe(false);
    expect(await readMission(pool, scope, foreign)).toBeNull();
    expect(await readMission(pool, scope, randomUUID())).toBeNull();
  });

  it("listMyClaims: own claims of the scope org, newest first, keyset", async () => {
    const { orgId, scope, creator, member } = await fresh();
    const m1 = await insertMission({ orgId, createdBy: creator, title: "A" });
    const m2 = await insertMission({ orgId, createdBy: creator, title: "B", status: "closed" });
    const m3 = await insertMission({ orgId, createdBy: creator, title: "C" });
    const c1 = await insertClaim({
      orgId,
      missionId: m1,
      memberId: member,
      createdAt: "2026-12-01T00:00:00Z",
    });
    const c2 = await insertClaim({
      orgId,
      missionId: m2,
      memberId: member,
      createdAt: "2026-12-02T00:00:00Z",
      status: "approved",
    });
    await insertClaim({ orgId, missionId: m3, memberId: creator });
    const p1 = await listMyClaims(pool, scope, member, { limit: 1, before: null });
    expect(p1.items.map((i) => i.id)).toEqual([c2]);
    expect(p1.items[0].mission).toEqual({ id: m2, title: "B", status: "closed", rewardPoints: 5 });
    expect(p1.items[0].status).toBe("approved");
    expect(p1.nextCursor).toBe(c2);
    const p2 = await listMyClaims(pool, scope, member, { limit: 1, before: p1.nextCursor });
    expect(p2.items.map((i) => i.id)).toEqual([c1]);
    expect(p2.nextCursor).toBeNull();
    const other = newOrg();
    expect(
      (await listMyClaims(pool, other.scope, member, { limit: 5, before: null })).items,
    ).toEqual([]);
  });

  it("listPendingClaims: pending only, oldest first, with display name; another org -> []", async () => {
    const { orgId, scope, creator, member } = await fresh();
    const third = await addMember(pool, orgId);
    const mid = await insertMission({ orgId, createdBy: creator });
    const late = await insertClaim({
      orgId,
      missionId: mid,
      memberId: member,
      createdAt: "2026-12-02T00:00:00Z",
    });
    const early = await insertClaim({
      orgId,
      missionId: mid,
      memberId: third,
      createdAt: "2026-12-01T00:00:00Z",
    });
    await insertClaim({ orgId, missionId: mid, memberId: creator, status: "withdrawn" });
    const list = await listPendingClaims(pool, scope, mid);
    expect(list.map((c) => c.id)).toEqual([early, late]);
    expect(list[0].member).toEqual({ id: third, displayName: "Test Member" });
    expect(await listPendingClaims(pool, newOrg().scope, mid)).toEqual([]);
  });

  it("countWaitingForCreator: pending claims on the member's missions, open and closed, own org only", async () => {
    const { orgId, scope, creator, member } = await fresh();
    const other = await fresh();
    const open = await insertMission({ orgId, createdBy: creator });
    const closed = await insertMission({ orgId, createdBy: creator, status: "closed" });
    const notMine = await insertMission({ orgId, createdBy: member });
    await insertClaim({ orgId, missionId: open, memberId: member });
    await insertClaim({ orgId, missionId: closed, memberId: member });
    await insertClaim({ orgId, missionId: notMine, memberId: creator });
    await insertClaim({ orgId, missionId: open, memberId: creator, status: "withdrawn" });
    expect(await countWaitingForCreator(pool, scope, creator)).toBe(2);
    expect(await countWaitingForCreator(pool, other.scope, creator)).toBe(0);
  });
});
