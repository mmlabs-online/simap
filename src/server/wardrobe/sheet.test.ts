import { afterEach, describe, expect, it, vi } from "vitest";
import { DriveError } from "@/server/drive/client";
import { DriveConfigError } from "@/server/drive/config";
import type { OrgDrive } from "@/server/drive/drive";
import type { OrgScope } from "@/server/http/org-scope";
import { encodeRgba, filledSheet, rawPng, sheetPixels } from "@/test/wardrobe-sheet-fixtures";
import {
  checkSheetBytes,
  createWardrobeItem,
  getWardrobeSheet,
  replaceWardrobeSheet,
} from "./sheet";

vi.mock("server-only", () => ({}));

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as unknown as OrgScope;
const SUB = "22222222-2222-4222-8222-222222222222";
const V = { slot: "top", name: "Polo", recolourable: false, hairMode: null } as const;
const bytes = new Uint8Array([1, 2, 3]);

afterEach(() => vi.restoreAllMocks());

type Plan = { pre?: number; inTx?: number; fail?: "insert" | "audit" | "commit" };
/** A fake pool and Drive that record the order of every call. */
function harness(plan: Plan = {}, driveErr?: unknown) {
  const calls: string[] = [];
  const tx = {
    async query(text: string) {
      if (/^(begin|commit|rollback)$/.test(text)) {
        calls.push(text);
        if (text === "commit" && plan.fail === "commit") throw new Error("commit failed");
        return { rows: [] };
      }
      if (text.includes("wardrobe_items_seed") || text.includes("character_option_catalogs"))
        return { rows: [] };
      if (text.includes("count(*)")) {
        calls.push("tx:count");
        return { rows: [{ n: plan.inTx ?? 0 }] };
      }
      if (text.includes("insert into wardrobe_items")) {
        calls.push("tx:insert");
        if (plan.fail === "insert") throw new Error("insert failed");
        return {
          rows: [
            {
              id: "x",
              slot: "top",
              builtin_key: null,
              name: "Polo",
              hair_mode: null,
              recolourable: false,
              hidden: false,
              image_version: 1,
            },
          ],
        };
      }
      if (text.includes("insert into audit_log")) {
        calls.push("tx:audit");
        if (plan.fail === "audit") throw new Error("audit failed");
        return { rows: [] };
      }
      throw new Error(`unexpected sql: ${text}`);
    },
    release() {},
  };
  const pool = {
    async query(text: string) {
      if (text.includes("count(*)")) {
        calls.push("count");
        return { rows: [{ n: plan.pre ?? 0 }] };
      }
      calls.push("select");
      return { rows: plan.pre === -1 ? [] : [{ image_drive_file_id: "F1", image_version: 3 }] };
    },
    connect: async () => tx,
  };
  const drive: OrgDrive = {
    async uploadOrgFile(_o, f) {
      calls.push("upload");
      if (driveErr) throw driveErr;
      return { id: "NEWFILE", size: f.bytes.length, mimeType: f.mimeType };
    },
    async getFile(id) {
      calls.push(`get:${id}`);
      return { bytes: filledSheet("top"), contentType: "image/png" };
    },
    openFile: () => Promise.reject(new Error("not used")),
    async deleteFile(id) {
      calls.push(`delete:${id}`);
    },
  };
  return { calls, pool, getDrive: () => drive, driveOff: () => null };
}

describe("checkSheetBytes", () => {
  it("accepts a valid sheet and refuses each failure with its code", () => {
    expect(checkSheetBytes(filledSheet("top"), "top", false)).toEqual({ ok: true });
    expect(checkSheetBytes(filledSheet("top", { index: true }), "top", true)).toEqual({ ok: true });

    const p = sheetPixels("top");
    const apng = encodeRgba(p.width, p.height, p.data, { extra: [["acTL", new Uint8Array(8)]] });
    expect(checkSheetBytes(apng, "top", false)).toMatchObject({ code: "image_not_png" });
    expect(checkSheetBytes(new Uint8Array([1, 2, 3]), "top", false)).toMatchObject({
      code: "image_not_png",
    });

    expect(checkSheetBytes(filledSheet("face"), "top", false)).toMatchObject({
      status: 422,
      code: "image_bad_size",
    });
    const bad = rawPng({ ...p, raw: new Uint8Array(10) });
    expect(checkSheetBytes(bad, "top", false)).toMatchObject({ code: "image_not_png" });

    const miss = checkSheetBytes(filledSheet("top", { skip: ["walk.e.2"] }), "top", false);
    expect(miss).toEqual({ ok: false, status: 422, code: "missing_frame", cells: ["walk.e.2"] });
    const opaque = checkSheetBytes(filledSheet("top", { fill: ["stand.s"] }), "top", false);
    expect(opaque).toMatchObject({ code: "background_not_transparent", cells: ["stand.s"] });
    expect(checkSheetBytes(filledSheet("top"), "top", true)).toMatchObject({
      code: "no_index_colours",
    });
  });
});

describe("checkSheetBytes pet", () => {
  it("is ok for a pet sheet, image_bad_size for a top-sized one, index_colours_not_allowed with cells", () => {
    expect(checkSheetBytes(filledSheet("pet"), "pet", false)).toEqual({ ok: true });
    expect(checkSheetBytes(filledSheet("top"), "pet", false)).toMatchObject({
      status: 422,
      code: "image_bad_size",
    });
    const r = checkSheetBytes(filledSheet("pet", { index: true }), "pet", false);
    expect(r).toMatchObject({ ok: false, status: 422, code: "index_colours_not_allowed" });
    expect((r as { cells: string[] }).cells).toHaveLength(16);
  });
});

describe("createWardrobeItem", () => {
  it("runs count, upload, then tx(count, insert, audit) and never deletes on success", async () => {
    const h = harness();
    const r = await createWardrobeItem(h.pool, h.getDrive, scope, SUB, V, bytes);
    expect(r).toMatchObject({ ok: true, value: { slot: "top", name: "Polo" } });
    expect(h.calls).toEqual([
      "count",
      "upload",
      "begin",
      "tx:count",
      "tx:insert",
      "tx:audit",
      "commit",
    ]);
  });

  it("cap pre-check refuses with 409 option_limit and no Drive call", async () => {
    const h = harness({ pre: 100 });
    const r = await createWardrobeItem(h.pool, h.getDrive, scope, SUB, V, bytes);
    expect(r).toMatchObject({ ok: false, status: 409, code: "option_limit" });
    expect(h.calls).toEqual(["count"]);
  });

  it("an in-tx cap hit after the upload refuses and deletes the new file", async () => {
    const h = harness({ inTx: 100 });
    const r = await createWardrobeItem(h.pool, h.getDrive, scope, SUB, V, bytes);
    expect(r).toMatchObject({ ok: false, status: 409, code: "option_limit" });
    expect(h.calls).toEqual(["count", "upload", "begin", "tx:count", "rollback", "delete:NEWFILE"]);
  });

  it("an audit failure after the insert keeps the file, logs an orphan and rethrows", async () => {
    const h = harness({ fail: "audit" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createWardrobeItem(h.pool, h.getDrive, scope, SUB, V, bytes)).rejects.toThrow(
      "audit failed",
    );
    expect(h.calls.some((c) => c.startsWith("delete:"))).toBe(false);
    expect(log.mock.calls[0]![0]).toContain("wardrobe_drive_orphan");
  });

  it("a COMMIT failure also keeps the file", async () => {
    const h = harness({ fail: "commit" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createWardrobeItem(h.pool, h.getDrive, scope, SUB, V, bytes)).rejects.toThrow();
    expect(h.calls.some((c) => c.startsWith("delete:"))).toBe(false);
  });

  it("an insert failure before it applied deletes the new file and rethrows", async () => {
    const h = harness({ fail: "insert" });
    await expect(createWardrobeItem(h.pool, h.getDrive, scope, SUB, V, bytes)).rejects.toThrow(
      "insert failed",
    );
    expect(h.calls.at(-1)).toBe("delete:NEWFILE");
  });

  it("Drive failures give 502 or 503 (never 401/403) and open no transaction", async () => {
    const cases: [unknown, number][] = [
      [new DriveError("drive_forbidden"), 502],
      [new DriveError("drive_unavailable"), 503],
      [new DriveConfigError("off"), 503],
    ];
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [err, status] of cases) {
      const h = harness({}, err);
      const r = await createWardrobeItem(h.pool, h.getDrive, scope, SUB, V, bytes);
      expect(r).toMatchObject({ ok: false, status });
      expect(h.calls).toEqual(["count", "upload"]);
    }
    const off = harness();
    const r = await createWardrobeItem(off.pool, off.driveOff, scope, SUB, V, bytes);
    expect(r).toMatchObject({ ok: false, status: 503, code: "images_unavailable" });
    expect(off.calls).toEqual(["count"]);
  });
});

describe("getWardrobeSheet", () => {
  const ID = "33333333-3333-4333-8333-333333333333";

  it("a missing row or no file is 404 with no Drive call", async () => {
    const h = harness({ pre: -1 });
    expect(await getWardrobeSheet(h.pool, h.getDrive, scope, ID, null)).toMatchObject({
      status: 404,
    });
    expect(h.calls).toEqual(["select"]);
  });

  it("a matching If-None-Match is 304 with no Drive call; otherwise the bytes and the ETag", async () => {
    const h = harness();
    const etag = `"${ID}-3"`;
    expect(await getWardrobeSheet(h.pool, h.getDrive, scope, ID, etag)).toEqual({
      ok: true,
      value: { kind: "not_modified", etag },
    });
    expect(h.calls).toEqual(["select"]);
    const r = await getWardrobeSheet(h.pool, h.getDrive, scope, ID, '"other"');
    expect(r).toMatchObject({ ok: true, value: { kind: "bytes", etag } });
    expect(h.calls).toEqual(["select", "select", "get:F1"]);
  });

  it("stored bytes that are not a PNG give 502", async () => {
    const h = harness();
    const drive: OrgDrive = {
      uploadOrgFile: async () => {
        throw new Error("no");
      },
      getFile: async () => ({ bytes: new Uint8Array([9]), contentType: null }),
      openFile: () => Promise.reject(new Error("not used")),
      deleteFile: async () => {},
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await getWardrobeSheet(h.pool, () => drive, scope, ID, null);
    expect(r).toMatchObject({ ok: false, status: 502, code: "drive_error" });
  });
});

describe("replaceWardrobeSheet", () => {
  const ID = "33333333-3333-4333-8333-333333333333";
  type Cur = {
    slot: string;
    builtin_key: string | null;
    recolourable: boolean;
    image_drive_file_id: string | null;
  };
  const CUR: Cur = {
    slot: "top",
    builtin_key: null,
    recolourable: false,
    image_drive_file_id: "OLD",
  };
  type RPlan = {
    cur?: Cur | null;
    gone?: boolean; // the row is gone on the re-read after a lost race
    cas?: boolean; // the update matches no row
    fail?: "update" | "audit";
    deleteFails?: boolean;
  };
  function rh(plan: RPlan = {}, driveErr?: unknown) {
    const calls: string[] = [];
    let reads = 0;
    const tx = {
      async query(text: string) {
        if (/^(begin|commit|rollback)$/.test(text)) {
          calls.push(text);
          return { rows: [] };
        }
        if (text.includes("wardrobe_items_seed") || text.includes("character_option_catalogs"))
          return { rows: [] };
        if (text.includes("update wardrobe_items")) {
          calls.push("tx:update");
          if (plan.fail === "update") throw new Error("update failed");
          if (plan.cas) return { rows: [] };
          return {
            rows: [
              {
                id: ID,
                slot: "top",
                builtin_key: null,
                name: "Polo",
                hair_mode: null,
                recolourable: false,
                hidden: false,
                image_version: 4,
              },
            ],
          };
        }
        if (text.includes("insert into audit_log")) {
          calls.push("tx:audit");
          if (plan.fail === "audit") throw new Error("audit failed");
          return { rows: [] };
        }
        throw new Error(`unexpected sql: ${text}`);
      },
      release() {},
    };
    const pool = {
      async query() {
        calls.push("select");
        reads++;
        const cur = plan.cur === undefined ? CUR : plan.cur;
        if (reads > 1 && plan.gone) return { rows: [] };
        return { rows: cur ? [cur] : [] };
      },
      connect: async () => tx,
    };
    const drive: OrgDrive = {
      async uploadOrgFile(_o, f) {
        calls.push("upload");
        if (driveErr) throw driveErr;
        return { id: "NEWFILE", size: f.bytes.length, mimeType: f.mimeType };
      },
      getFile: async () => ({ bytes: new Uint8Array(), contentType: null }),
      openFile: () => Promise.reject(new Error("not used")),
      async deleteFile(id) {
        calls.push(`delete:${id}`);
        if (plan.deleteFails) throw new Error("delete failed");
      },
    };
    return { calls, pool, getDrive: () => drive };
  }
  const run = (h: ReturnType<typeof rh>, b: Uint8Array = filledSheet("top")) =>
    replaceWardrobeSheet(h.pool, h.getDrive, scope, SUB, ID, b);

  it("refuses before upload: missing 404, builtin 422 not_allowed, no file 404, sheet check 422", async () => {
    for (const [plan, status, code] of [
      [{ cur: null }, 404, "not_found"],
      [{ cur: { ...CUR, builtin_key: "polo" } }, 422, "not_allowed"],
      [{ cur: { ...CUR, image_drive_file_id: null } }, 404, "not_found"],
    ] as [RPlan, number, string][]) {
      const h = rh(plan);
      expect(await run(h)).toMatchObject({ ok: false, status, code });
      expect(h.calls).toEqual(["select"]);
    }
    const h = rh();
    expect(await run(h, filledSheet("face"))).toMatchObject({
      status: 422,
      code: "image_bad_size",
    });
    expect(h.calls).toEqual(["select"]);
  });

  it("checks the sheet against the stored slot and recolourable", async () => {
    const indexed = filledSheet("top", { index: true });
    expect(await run(rh(), indexed)).toMatchObject({ ok: true });
    const h = rh({ cur: { ...CUR, recolourable: true } });
    expect(await run(h)).toMatchObject({ status: 422, code: "no_index_colours" });
    expect(await run(rh({ cur: { ...CUR, recolourable: true } }), indexed)).toMatchObject({
      ok: true,
    });
  });

  it("replace checks a pet against the pet template", async () => {
    const petCur = { ...CUR, slot: "pet" };
    expect(await run(rh({ cur: petCur }), filledSheet("pet"))).toMatchObject({ ok: true });
    const h = rh({ cur: petCur });
    expect(await run(h, filledSheet("top"))).toMatchObject({ status: 422, code: "image_bad_size" });
    expect(h.calls).toEqual(["select"]);
    expect(await run(rh({ cur: petCur }), filledSheet("pet", { index: true }))).toMatchObject({
      status: 422,
      code: "index_colours_not_allowed",
    });
  });

  it("uploads, then runs the CAS tx, then deletes the old file", async () => {
    const h = rh();
    expect(await run(h)).toMatchObject({ ok: true, value: { slot: "top", name: "Polo" } });
    expect(h.calls).toEqual([
      "select",
      "upload",
      "begin",
      "tx:update",
      "tx:audit",
      "commit",
      "delete:OLD",
    ]);
  });

  it("CAS loss gives 409 image_changed, deletes the new file and keeps the old", async () => {
    const h = rh({ cas: true });
    expect(await run(h)).toMatchObject({ ok: false, status: 409, code: "image_changed" });
    expect(h.calls).toEqual([
      "select",
      "upload",
      "begin",
      "tx:update",
      "commit",
      "delete:NEWFILE",
      "select",
    ]);
  });

  it("an item gone during the race gives 404 and deletes the new file", async () => {
    const h = rh({ cas: true, gone: true });
    expect(await run(h)).toMatchObject({ ok: false, status: 404 });
    expect(h.calls).toContain("delete:NEWFILE");
  });

  it("Drive failures give 502 or 503 and open no transaction", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [err, status] of [
      [new DriveError("drive_forbidden"), 502],
      [new DriveError("drive_unavailable"), 503],
    ] as [unknown, number][]) {
      const h = rh({}, err);
      expect(await run(h)).toMatchObject({ ok: false, status });
      expect(h.calls).toEqual(["select", "upload"]);
    }
  });

  it("a throw before the update deletes the new file; after the update it logs an orphan and keeps it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const before = rh({ fail: "update" });
    await expect(run(before)).rejects.toThrow("update failed");
    expect(before.calls.at(-1)).toBe("delete:NEWFILE");
    const after = rh({ fail: "audit" });
    await expect(run(after)).rejects.toThrow("audit failed");
    expect(after.calls.some((c) => c.startsWith("delete:"))).toBe(false);
    expect(log.mock.calls.at(-1)![0]).toContain("wardrobe_drive_orphan");
  });

  it("an old-file delete failure logs an orphan and the result is still ok", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const h = rh({ deleteFails: true });
    expect(await run(h)).toMatchObject({ ok: true });
    expect(log.mock.calls[0]![0]).toContain("wardrobe_drive_orphan");
  });
});
