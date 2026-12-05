import { afterEach, describe, expect, it, vi } from "vitest";
import { DriveError } from "@/server/drive/client";
import { DriveConfigError } from "@/server/drive/config";
import type { OrgDrive } from "@/server/drive/drive";
import type { OrgScope } from "@/server/http/org-scope";
import { encodeRgba, filledSheet, rawPng, sheetPixels } from "@/test/wardrobe-sheet-fixtures";
import { checkSheetBytes, createWardrobeItem, getWardrobeSheet } from "./sheet";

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
      deleteFile: async () => {},
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await getWardrobeSheet(h.pool, () => drive, scope, ID, null);
    expect(r).toMatchObject({ ok: false, status: 502, code: "drive_error" });
  });
});
