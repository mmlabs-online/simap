import { describe, expect, it, vi } from "vitest";
import type { OrgDrive } from "@/server/drive/drive";
import type { OrgScope } from "@/server/http/org-scope";

vi.mock("server-only", () => ({}));

import { getSeatSetImage, removeSeatSetImage, seatSetArtEtag, setSeatSetImage } from "./art";

const SUB = "44444444-4444-4444-8444-444444444444";
const ID = "33333333-3333-4333-8333-333333333333";
const scope = { orgId: "org-1" } as unknown as OrgScope;
const OLD = "oldfileid_12345";
const NEW = "newfileid_12345";
const bytes = new Uint8Array([1, 2, 3]);

type Opts = {
  set?: { mode: string; desk_key: string | null; chair_key: string | null } | null;
  lockedSet?: { mode: string; desk_key: string | null; chair_key: string | null } | null;
  file?: string | null;
  version?: number;
  casRows?: number;
};

function harness(o: Opts = {}) {
  const set =
    o.set === undefined
      ? { mode: "desk_chair", desk_key: "desk.single", chair_key: "chair.office" }
      : o.set;
  const sql: string[] = [];
  const values: unknown[][] = [];
  const query = async (text: string, v: unknown[] = []) => {
    const t = text.replace(/\s+/g, " ").trim();
    sql.push(t);
    values.push(v);
    if (/^(begin|commit|rollback)$/.test(t)) return { rows: [] };
    if (t.startsWith("select s.mode")) {
      return { rows: set ? [{ ...set, file: o.file ?? null, version: o.version ?? 0 }] : [] };
    }
    if (t.startsWith("select mode, desk_key, chair_key from seat_sets")) {
      const l = o.lockedSet === undefined ? set : o.lockedSet;
      return { rows: l ? [l] : [] };
    }
    if (t.startsWith("select 1 from seat_sets")) return { rows: set ? [{}] : [] };
    if (t.startsWith("insert into seat_set_art")) {
      return { rows: o.casRows === 0 ? [] : [{ image_version: (o.version ?? 0) + 1 }] };
    }
    if (
      t.startsWith(
        "select drive_file_id as file from seat_set_art where org_id = $1 and seat_set_id",
      )
    ) {
      return { rows: o.file !== undefined && o.file !== null ? [{ file: o.file }] : [] };
    }
    if (t.startsWith("update seat_set_art")) return { rows: [{ version: (o.version ?? 0) + 1 }] };
    if (t.startsWith("select id, name")) {
      return {
        rows: [
          {
            id: ID,
            name: "S",
            mode: "desk_chair",
            desk_key: "desk.single",
            chair_key: "chair.office",
            hidden: false,
            is_default: false,
          },
        ],
      };
    }
    return { rows: [] };
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const uploads: unknown[] = [];
  const deletes: string[] = [];
  const orgDrive = {
    uploadOrgFile: async (...a: unknown[]) => {
      uploads.push(a);
      return { id: NEW };
    },
    deleteFile: async (id: string) => void deletes.push(id),
  } as unknown as OrgDrive;
  return { pool, sql, values, uploads, deletes, drive: () => orgDrive };
}
const idx = (h: { sql: string[] }, re: RegExp) => h.sql.findIndex((t) => re.test(t));

describe("setSeatSetImage (mocked db)", () => {
  it("read is a plain select; the tx is begin, seat_sets for share, upsert with compare-and-set, audit, art reload, commit", async () => {
    const h = harness({ file: OLD, version: 2 });
    const r = await setSeatSetImage(h.pool, h.drive, scope, SUB, ID, "desk", "n", bytes);
    expect(r.ok).toBe(true);
    expect(h.sql[0]).not.toMatch(/for (share|update|no key)/);
    const order = [
      /^begin$/,
      /seat_sets where org_id = \$1 and id = \$2 for share$/,
      /^insert into seat_set_art .* on conflict .* where seat_set_art\.drive_file_id is not distinct from \$6::text and seat_set_art\.image_version = \$7 returning/,
      /^insert into audit/,
      /from seat_set_art where org_id = \$1 and seat_set_id = any/,
      /^commit$/,
    ].map((re) => idx(h, re));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const up = h.values[idx(h, /^insert into seat_set_art/)]!;
    expect(up).toEqual(["org-1", ID, "desk", "n", NEW, OLD, 2]);
    expect(h.deletes).toEqual([OLD]);
    expect(
      h.sql.every(
        (t) => !/^select .*seat_set_art/.test(t) || /org_id = \$1|s\.org_id = \$1/.test(t),
      ),
    ).toBe(true);
  });

  it("set not found gives 404, role not used and dir not allowed give 422 not_allowed; no Drive call", async () => {
    let h = harness({ set: null });
    expect(
      await setSeatSetImage(h.pool, h.drive, scope, SUB, ID, "desk", "n", bytes),
    ).toMatchObject({ status: 404 });
    h = harness({ set: { mode: "desk", desk_key: "desk.single", chair_key: null } });
    expect(await setSeatSetImage(h.pool, h.drive, scope, SUB, ID, "chair", "n", bytes)).toEqual({
      ok: false,
      status: 422,
      code: "not_allowed",
    });
    h = harness({ set: { mode: "chair", desk_key: null, chair_key: "chair.office" } });
    expect(
      await setSeatSetImage(h.pool, h.drive, scope, SUB, ID, "desk", "s", bytes),
    ).toMatchObject({ status: 422 });
    h = harness({ set: { mode: "desk_chair", desk_key: "nope", chair_key: "chair.office" } });
    expect(
      await setSeatSetImage(h.pool, h.drive, scope, SUB, ID, "desk", "s", bytes),
    ).toMatchObject({ status: 422 });
    expect(h.uploads).toEqual([]);
    expect(h.sql.some((t) => /^(begin|insert|update)/.test(t))).toBe(false);
  });

  it("a lost race or a mode change under the lock gives 409 image_changed and deletes the new file", async () => {
    let h = harness({ casRows: 0 });
    expect(await setSeatSetImage(h.pool, h.drive, scope, SUB, ID, "desk", "n", bytes)).toEqual({
      ok: false,
      status: 409,
      code: "image_changed",
    });
    expect(h.deletes).toEqual([NEW]);
    h = harness({ lockedSet: { mode: "chair", desk_key: null, chair_key: "chair.office" } });
    expect(
      await setSeatSetImage(h.pool, h.drive, scope, SUB, ID, "desk", "n", bytes),
    ).toMatchObject({ status: 409 });
    expect(h.sql.some((t) => /^insert into seat_set_art/.test(t))).toBe(false);
    expect(h.deletes).toEqual([NEW]);
  });
});

describe("removeSeatSetImage (mocked db)", () => {
  it("begin, seat_sets for share, art row for no key update, update, audit, commit; then deletes the file", async () => {
    const h = harness({ file: OLD, version: 2 });
    expect(await removeSeatSetImage(h.pool, h.drive, scope, SUB, ID, "chair", "s")).toEqual({
      ok: true,
      value: null,
    });
    const order = [
      /^begin$/,
      /^select 1 from seat_sets .* for share$/,
      /from seat_set_art .* for no key update$/,
      /^update seat_set_art set drive_file_id = null, image_version = image_version \+ 1/,
      /^insert into audit/,
      /^commit$/,
    ].map((re) => idx(h, re));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(h.deletes).toEqual([OLD]);
  });

  it("no row or null file gives no update, no audit and no Drive call; no set gives 404", async () => {
    const h = harness({ file: null });
    expect(await removeSeatSetImage(h.pool, h.drive, scope, SUB, ID, "chair", "s")).toEqual({
      ok: true,
      value: null,
    });
    expect(h.sql.some((t) => /^(update|insert)/.test(t))).toBe(false);
    expect(h.deletes).toEqual([]);
    const g = harness({ set: null });
    expect(await removeSeatSetImage(g.pool, g.drive, scope, SUB, ID, "chair", "s")).toMatchObject({
      status: 404,
    });
  });
});

describe("getSeatSetImage", () => {
  it("ETag is set-<id>-<role>-<dir>-<version>-<org12>; a match answers 304 before any Drive call; no file gives 404", async () => {
    const etag = seatSetArtEtag(scope, ID, "desk", "n", 3);
    expect(etag).toMatch(new RegExp(`^"set-${ID}-desk-n-3-[0-9a-f]{12}"$`));
    const query = vi.fn(async (_t: string, _v: unknown[]) => ({
      rows: [{ file: OLD, version: 3 }],
    }));
    const getDrive = vi.fn(() => null);
    expect(await getSeatSetImage({ query }, getDrive, scope, ID, "desk", "n", etag)).toEqual({
      ok: true,
      value: { kind: "not_modified", etag },
    });
    expect(getDrive).not.toHaveBeenCalled();
    const none = vi.fn(async () => ({ rows: [{ file: null, version: 4 }] }));
    expect(
      await getSeatSetImage({ query: none }, getDrive, scope, ID, "desk", "n", null),
    ).toMatchObject({ status: 404 });
    expect(query.mock.calls[0]![1]).toEqual(["org-1", ID, "desk", "n"]);
  });
});
