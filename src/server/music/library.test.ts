import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { DriveError } from "@/server/drive/client";
import type { OrgScope } from "@/server/http/org-scope";
import { getTrackAudio, listTracks, uploadMemberTrack, uploadTrack } from "./library";

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as unknown as OrgScope;
const SUB = "22222222-2222-4222-8222-222222222222";
const bytes = new Uint8Array([1, 2, 3, 4]);
const t = { bytes, format: "mp3" as const, durationMs: 1000, title: "T", artist: null };
const FULL = String(MUSIC_LIMITS.libraryBytes - 3);

const trackRow = {
  id: "33333333-3333-4333-8333-333333333333",
  title: "T",
  artist: null,
  format: "mp3",
  duration_ms: 1000,
  size_bytes: "4",
  drive_file_id: "DRIVEFILE12345",
  etag: "a".repeat(64),
  licence_confirmed_by: SUB,
  licence_confirmed_at: new Date(),
  uploaded_by: SUB,
  uploaded_at: new Date(),
  hidden: false,
  source: "admin",
};

/** Fake db: `used` answers the sum query (pre-check first, then the in-tx re-check). */
function fakeDb(
  opts: {
    used?: string[];
    member?: string[];
    failOn?: RegExp;
    rowPresent?: boolean;
    checkFails?: boolean;
  } = {},
) {
  const used = [...(opts.used ?? ["0", "0"])];
  const member = [...(opts.member ?? ["0", "0"])];
  const sql: string[] = [];
  const params: unknown[][] = [];
  const query = async (text: string, values: unknown[] = []) => {
    sql.push(text);
    params.push(values);
    if (opts.failOn?.test(text)) throw new Error("db boom");
    if (/select 1 from music_tracks/.test(text)) {
      if (opts.checkFails) throw new Error("check boom");
      return { rows: opts.rowPresent ? [{ "?column?": 1 }] : [] };
    }
    if (/sum\(size_bytes\)/.test(text) && /uploaded_by = \$2/.test(text))
      return { rows: [{ n: member.shift() ?? "0" }] };
    if (/sum\(size_bytes\)/.test(text)) return { rows: [{ n: used.shift() ?? "0" }] };
    if (/insert into music_tracks/.test(text)) return { rows: [trackRow] };
    return { rows: [] };
  };
  const release = vi.fn();
  return { query, connect: async () => ({ query, release }), sql, params };
}

const fakeDrive = (upload?: () => Promise<unknown>) => {
  const uploadOrgFile = vi.fn(
    upload ?? (async () => ({ id: "DRIVEFILE12345", size: 4, mimeType: "x" })),
  );
  const deleteFile = vi.fn(async () => {});
  return {
    uploadOrgFile,
    deleteFile,
    getter: () => ({ uploadOrgFile, deleteFile, getFile: vi.fn() }) as never,
  };
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("uploadTrack", () => {
  it("pre-check over the limit returns 409 library_full with no Drive call", async () => {
    const d = fakeDrive();
    const r = await uploadTrack(fakeDb({ used: [FULL] }) as never, d.getter, scope, SUB, t);
    expect(r).toEqual({ ok: false, status: 409, code: "library_full" });
    expect(d.uploadOrgFile).not.toHaveBeenCalled();
  });

  it("uploads to Drive as music-<uuid>.mp3 / .m4a with the right MIME, maxBytes, timeoutMs; etag is the sha256 hex", async () => {
    const d = fakeDrive();
    const db = fakeDb();
    const r = await uploadTrack(db as never, d.getter, scope, SUB, t);
    expect(r.ok).toBe(true);
    const [org, f] = d.uploadOrgFile.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(org).toBe(scope.orgId);
    expect(f).toMatchObject({
      mimeType: "audio/mpeg",
      maxBytes: MUSIC_LIMITS.fileBytes,
      timeoutMs: 120_000,
    });
    expect(f.name).toMatch(/^music-[0-9a-f-]{36}\.mp3$/);
    const d2 = fakeDrive();
    await uploadTrack(fakeDb() as never, d2.getter, scope, SUB, { ...t, format: "mp4" });
    const f2 = (d2.uploadOrgFile.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(f2).toMatchObject({ mimeType: "audio/mp4" });
    expect(f2.name).toMatch(/\.m4a$/);
    expect(JSON.stringify(r)).not.toContain("DRIVEFILE12345");
  });

  it("a Drive failure maps to 502 drive_error or 503 unavailable, never 401/403 or images_unavailable", async () => {
    for (const [code, status, out] of [
      ["drive_auth", 502, "drive_error"],
      ["drive_forbidden", 502, "drive_error"],
      ["drive_unavailable", 503, "unavailable"],
      ["drive_rate_limited", 503, "unavailable"],
    ] as const) {
      const d = fakeDrive(async () => {
        throw new DriveError(code as never);
      });
      const r = await uploadTrack(fakeDb() as never, d.getter, scope, SUB, t);
      expect(r).toEqual({ ok: false, status, code: out });
    }
  });

  it("the transaction refuses at the re-check: Drive file deleted, 409 library_full", async () => {
    const d = fakeDrive();
    const r = await uploadTrack(fakeDb({ used: ["0", FULL] }) as never, d.getter, scope, SUB, t);
    expect(r).toEqual({ ok: false, status: 409, code: "library_full" });
    expect(d.deleteFile).toHaveBeenCalledWith("DRIVEFILE12345");
  });

  it("a throw before the insert deletes the Drive file and rethrows", async () => {
    const d = fakeDrive();
    await expect(
      uploadTrack(fakeDb({ failOn: /pg_advisory_xact_lock/ }) as never, d.getter, scope, SUB, t),
    ).rejects.toThrow("db boom");
    expect(d.deleteFile).toHaveBeenCalledTimes(1);
  });

  it("a throw after the insert: row absent deletes the file; row present or the check throwing keeps it and logs the track id only", async () => {
    const d = fakeDrive();
    await expect(
      uploadTrack(fakeDb({ failOn: /insert into audit_log/ }) as never, d.getter, scope, SUB, t),
    ).rejects.toThrow("db boom");
    expect(d.deleteFile).toHaveBeenCalledWith("DRIVEFILE12345");

    for (const db of [{ rowPresent: true }, { checkFails: true }]) {
      const d2 = fakeDrive();
      vi.mocked(console.error).mockClear();
      await expect(
        uploadTrack(
          fakeDb({ failOn: /insert into audit_log/, ...db }) as never,
          d2.getter,
          scope,
          SUB,
          t,
        ),
      ).rejects.toThrow("db boom");
      expect(d2.deleteFile).not.toHaveBeenCalled();
      const logged = vi.mocked(console.error).mock.calls.map((c) => String(c[0]));
      const orphan = logged.find((l) => l.includes("music_drive_orphan"));
      expect(orphan).toContain("trackId");
      expect(orphan).not.toContain("DRIVEFILE12345");
    }
  });

  it("Admin upload inserts source 'admin' and never runs the member sum", async () => {
    const db = fakeDb();
    const r = await uploadTrack(db as never, fakeDrive().getter, scope, SUB, t);
    expect(r.ok).toBe(true);
    const i = db.sql.findIndex((x) => /insert into music_tracks/.test(x));
    expect(db.params[i]![10]).toBe("admin");
    expect(db.sql.some((x) => /uploaded_by = \$2/.test(x))).toBe(false);
  });
});

describe("uploadMemberTrack", () => {
  const m = { bytes, durationMs: 1000, title: "T", artist: null };
  const QUOTA = String(MUSIC_LIMITS.memberBytes);

  it("library_full is checked before member_quota; no Drive call", async () => {
    const d = fakeDrive();
    const db = fakeDb({ used: [FULL], member: [QUOTA] });
    const r = await uploadMemberTrack(db as never, d.getter, scope, SUB, m);
    expect(r).toEqual({ ok: false, status: 409, code: "library_full" });
    expect(d.uploadOrgFile).not.toHaveBeenCalled();
  });

  it("member sum plus size over 500 MB is 409 member_quota with no Drive call; exactly 500 MB passes", async () => {
    const d = fakeDrive();
    const over = String(MUSIC_LIMITS.memberBytes - 3);
    const r = await uploadMemberTrack(fakeDb({ member: [over] }) as never, d.getter, scope, SUB, m);
    expect(r).toEqual({ ok: false, status: 409, code: "member_quota" });
    expect(d.uploadOrgFile).not.toHaveBeenCalled();
    const exact = String(MUSIC_LIMITS.memberBytes - 4);
    const ok = await uploadMemberTrack(
      fakeDb({ member: [exact, exact] }) as never,
      fakeDrive().getter,
      scope,
      SUB,
      m,
    );
    expect(ok.ok).toBe(true);
  });

  it("member sum SQL: org_id = $1, uploaded_by = $2, source = 'lounge', deleted_at is null", async () => {
    const db = fakeDb();
    await uploadMemberTrack(db as never, fakeDrive().getter, scope, SUB, m);
    const i = db.sql.findIndex((x) => /uploaded_by = \$2/.test(x));
    expect(db.sql[i]).toMatch(
      /org_id = \$1 and uploaded_by = \$2 and source = 'lounge' and deleted_at is null/,
    );
    expect(db.params[i]).toEqual([scope.orgId, SUB]);
  });

  it("the in-transaction member_quota re-check deletes the Drive file and is 409", async () => {
    const d = fakeDrive();
    const over = String(MUSIC_LIMITS.memberBytes - 3);
    const r = await uploadMemberTrack(
      fakeDb({ member: ["0", over] }) as never,
      d.getter,
      scope,
      SUB,
      m,
    );
    expect(r).toEqual({ ok: false, status: 409, code: "member_quota" });
    expect(d.deleteFile).toHaveBeenCalledWith("DRIVEFILE12345");
  });

  it("insert sets uploaded_by = licence_confirmed_by = sub and source 'lounge'; audit meta; Drive name and type", async () => {
    const d = fakeDrive();
    const db = fakeDb();
    const r = await uploadMemberTrack(db as never, d.getter, scope, SUB, m);
    expect(r.ok).toBe(true);
    const i = db.sql.findIndex((x) => /insert into music_tracks/.test(x));
    expect(db.sql[i]).toMatch(/\$10::uuid, now\(\), \$10::uuid, \$11::text/);
    expect(db.params[i]![9]).toBe(SUB);
    expect(db.params[i]![10]).toBe("lounge");
    expect(db.params[i]![4]).toBe("mp3");
    const a = db.sql.findIndex((x) => /insert into audit_log/.test(x));
    expect(db.params[a]).toContain("music.upload");
    const meta = JSON.parse(db.params[a]!.at(-1) as string);
    expect(meta).toMatchObject({ source: "lounge", licenceConfirmed: true, format: "mp3" });
    const arg = (
      d.uploadOrgFile.mock.calls[0] as unknown as [string, { name: string; mimeType: string }]
    )[1];
    expect(arg.name).toMatch(/^music-[0-9a-f-]{36}\.mp3$/);
    expect(arg.mimeType).toBe("audio/mpeg");
  });
});

describe("getTrackAudio", () => {
  const ETAG = `"${"a".repeat(64)}"`;
  const db = (row: Record<string, unknown> | null) =>
    ({ query: async () => ({ rows: row ? [row] : [] }) }) as never;
  const driveWith = (openFile: (...a: unknown[]) => Promise<unknown>) => {
    const getter = vi.fn(() => ({ openFile }) as never);
    return getter;
  };
  const body = new ReadableStream<Uint8Array>();
  const ok = () => vi.fn(async (..._a: unknown[]) => ({ body }));
  const o = { isAdmin: false, ifNoneMatch: null as string | null };
  const ID = trackRow.id;

  it("unknown id or another org's id → 404 not_found, drive getter never called", async () => {
    const getter = driveWith(ok());
    for (const id of [ID, "not-a-uuid"]) {
      const r = await getTrackAudio(db(null), getter, scope, id, o);
      expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    }
    expect(getter).not.toHaveBeenCalled();
  });

  it("shown track → stream with quoted etag; openFile gets the Drive id, size and timeouts", async () => {
    const openFile = ok();
    const signal = new AbortController().signal;
    const r = await getTrackAudio(db(trackRow), driveWith(openFile), scope, ID, { ...o, signal });
    expect(r).toEqual({
      ok: true,
      value: { kind: "stream", body, etag: ETAG, format: "mp3", sizeBytes: 4 },
    });
    expect(openFile).toHaveBeenCalledWith("DRIVEFILE12345", {
      expectedBytes: 4,
      signal,
      headerTimeoutMs: 15000,
      idleTimeoutMs: 15000,
    });
  });

  it("If-None-Match equal (plain, W/, list, *) → not_modified with no Drive call; different → stream", async () => {
    for (const h of [ETAG, `W/${ETAG}`, `"x", ${ETAG}`, "*"]) {
      const getter = driveWith(ok());
      const r = await getTrackAudio(db(trackRow), getter, scope, ID, { ...o, ifNoneMatch: h });
      expect(r).toEqual({ ok: true, value: { kind: "not_modified", etag: ETAG } });
      expect(getter).not.toHaveBeenCalled();
    }
    const r = await getTrackAudio(db(trackRow), driveWith(ok()), scope, ID, {
      ...o,
      ifNoneMatch: '"other"',
    });
    expect(r).toMatchObject({ ok: true, value: { kind: "stream" } });
  });

  it("hidden track → 404 for non-Admin (also with a matching If-None-Match), stream for Admin", async () => {
    const hidden = { ...trackRow, hidden: true };
    const getter = driveWith(ok());
    for (const ifNoneMatch of [null, ETAG]) {
      const r = await getTrackAudio(db(hidden), getter, scope, ID, { ...o, ifNoneMatch });
      expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    }
    expect(getter).not.toHaveBeenCalled();
    const r = await getTrackAudio(db(hidden), getter, scope, ID, { ...o, isAdmin: true });
    expect(r).toMatchObject({ ok: true, value: { kind: "stream" } });
  });

  it("Drive off or failing → 503 unavailable / 502 drive_error, never 401/403", async () => {
    const off = await getTrackAudio(db(trackRow), (() => null) as never, scope, ID, o);
    expect(off).toEqual({ ok: false, status: 503, code: "unavailable" });
    const cases: [DriveError["code"], number, string][] = [
      ["drive_unavailable", 503, "unavailable"],
      ["drive_rate_limited", 503, "unavailable"],
      ["drive_not_found", 502, "drive_error"],
      ["drive_forbidden", 502, "drive_error"],
      ["drive_auth", 502, "drive_error"],
      ["drive_bad_response", 502, "drive_error"],
    ];
    for (const [code, status, out] of cases) {
      const getter = driveWith(async () => {
        throw new DriveError(code, 403);
      });
      const r = await getTrackAudio(db(trackRow), getter, scope, ID, o);
      expect(r).toEqual({ ok: false, status, code: out });
    }
  });
});

describe("listTracks", () => {
  it("joins members on org_id and sub, scopes t.org_id = $1, maps uploadedByName and null", async () => {
    const calls: { text: string; values: unknown[] }[] = [];
    const db = {
      query: async (text: string, values: unknown[]) => {
        calls.push({ text, values });
        if (/sum\(size_bytes\)/.test(text)) return { rows: [{ n: "8" }] };
        return {
          rows: [
            { ...trackRow, uploaded_by_name: "Nguyễn Văn Ánh", uploaded_by_deactivated: true },
            { ...trackRow, id: "44444444-4444-4444-8444-444444444444", uploaded_by_name: null },
          ],
        };
      },
      connect: async () => {
        throw new Error("unused");
      },
    };
    const r = await listTracks(db as never, scope, { includeHidden: true, sub: "sub-1" });
    const list = calls[0]!;
    expect(list.text).toMatch(
      /left join members m on m\.org_id = t\.org_id and m\.sub = t\.uploaded_by/,
    );
    expect(list.text).toMatch(/where t\.org_id = \$1/);
    expect(list.values[0]).toBe(scope.orgId);
    expect(r.tracks.map((t) => t.uploadedByName)).toEqual(["Nguyễn Văn Ánh", null]);
    expect(r.tracks.map((t) => t.uploadedByDeactivated)).toEqual([true, false]);
    expect(JSON.stringify(r)).not.toMatch(/driveFileId|etag/);
  });

  const mineDb = (calls: { text: string; values: unknown[] }[]) => ({
    query: async (text: string, values: unknown[]) => {
      calls.push({ text, values });
      if (/sum\(size_bytes\)/.test(text)) return { rows: [{ n: "8" }] };
      return {
        rows: [
          { ...trackRow, mine: true },
          { ...trackRow, mine: false },
        ],
      };
    },
    connect: async () => {
      throw new Error("unused");
    },
  });

  it("listTracks sets mine from t.uploaded_by = $3 with the caller's sub", async () => {
    const calls: { text: string; values: unknown[] }[] = [];
    const r = await listTracks(mineDb(calls) as never, scope, {
      includeHidden: false,
      sub: "sub-1",
    });
    expect(calls[0]!.text).toMatch(/t\.uploaded_by = \$3/);
    expect(calls[0]!.text).toMatch(/where t\.org_id = \$1/);
    expect(calls[0]!.values).toEqual([scope.orgId, false, "sub-1"]);
    expect(r.tracks.map((t) => t.mine)).toEqual([true, false]);
  });

  it("listTracks returns memberQuota from memberBytesUsed with the caller's sub", async () => {
    const calls: { text: string; values: unknown[] }[] = [];
    const r = await listTracks(mineDb(calls) as never, scope, {
      includeHidden: false,
      sub: "sub-1",
    });
    expect(r.memberQuota).toEqual({ usedBytes: 8, limitBytes: 500 * 1024 * 1024 });
    const q = calls.find((c) => /uploaded_by = \$2/.test(c.text))!;
    expect(q.values).toEqual([scope.orgId, "sub-1"]);
  });
});
