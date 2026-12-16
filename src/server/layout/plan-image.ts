import "server-only";
import type { PlanImageMeta } from "@/lib/sprites/layout";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { etagMatches } from "@/server/drive/image-flow";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type PlanImageRefusal = { ok: false; status: 404; code: "not_found" };
export type PlanImageResult<T> = { ok: true; value: T } | PlanImageRefusal;
export type PlanImageRead =
  | { kind: "not_modified"; etag: string }
  | { kind: "bytes"; bytes: Buffer; mime: string; etag: string };

const notFound: PlanImageRefusal = { ok: false, status: 404, code: "not_found" };

/** Thrown inside a transaction to roll it back and answer with the refusal. */
class Abort extends Error {
  constructor(readonly refusal: PlanImageRefusal) {
    super("abort");
  }
}

const META_COLUMNS = "width, height, opacity, version";

type ImageIn = { mime: string; width: number; height: number; bytes: Buffer };

/**
 * The room lock, upsert and `room.plan_image_set` audit inside the caller's transaction. The room is locked `for
 * share` (the same order as chat; a concurrent room delete holds `for update`); one upsert bumps `version` on replace
 * and keeps the opacity. Null = no such room in the org, nothing written. sha256 and size are computed in SQL, so they
 * describe exactly the stored bytes.
 */
export async function putPlanImageTx(
  c: TxClient,
  scope: OrgScope,
  sub: string,
  roomId: string,
  img: ImageIn,
): Promise<PlanImageMeta | null> {
  const { rows: room } = await orgQuery(
    c,
    scope,
    "select 1 from rooms where org_id = $1 and id = $2 for share",
    [roomId],
  );
  if (!room[0]) return null;
  const { rows } = await orgQuery<PlanImageMeta & { size_bytes: number }>(
    c,
    scope,
    `insert into room_plan_image
       (org_id, room_id, mime, width, height, size_bytes, sha256, bytes, uploaded_by, uploaded_at)
     select o.org_id, $2::uuid, $3::text, $4::int, $5::int, octet_length($6::bytea), sha256($6::bytea),
            $6::bytea, $7::uuid, now()
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid
     on conflict (org_id, room_id) do update set
       mime = excluded.mime, width = excluded.width, height = excluded.height,
       size_bytes = excluded.size_bytes, sha256 = excluded.sha256, bytes = excluded.bytes,
       uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at,
       version = room_plan_image.version + 1
     returning ${META_COLUMNS}, size_bytes`,
    [roomId, img.mime, img.width, img.height, img.bytes, sub],
  );
  const row = rows[0]!;
  await writeAudit(c, scope, {
    actorSub: sub,
    action: "room.plan_image_set",
    entity: "room",
    entityId: roomId,
    meta: { width: row.width, height: row.height, size: row.size_bytes },
  });
  return { width: row.width, height: row.height, opacity: row.opacity, version: row.version };
}

/**
 * LAY-08 phase 2: set or replace a room's plan image in one transaction (see `putPlanImageTx`). Works whether or not
 * the room is occupied or disabled. Unknown room (or another org's) is 404 before any write.
 */
export async function setPlanImage(
  pool: TxPool,
  scope: OrgScope,
  sub: string,
  roomId: string,
  img: ImageIn,
): Promise<PlanImageResult<PlanImageMeta>> {
  try {
    const value = await withTx(pool, async (c) => {
      const meta = await putPlanImageTx(c, scope, sub, roomId, img);
      if (!meta) throw new Abort(notFound);
      return meta;
    });
    return { ok: true, value };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    throw err;
  }
}

/**
 * Read a room's plan image (Admin only, enforced by the route). A matching `If-None-Match` answers before the bytes
 * are read. No image or another org's room is 404. Never writes.
 */
export async function readPlanImage(
  db: Query,
  scope: OrgScope,
  roomId: string,
  ifNoneMatch: string | null,
): Promise<PlanImageResult<PlanImageRead>> {
  const { rows: meta } = await orgQuery<{ mime: string; sha: string }>(
    db,
    scope,
    "select mime, encode(sha256, 'hex') as sha from room_plan_image where org_id = $1 and room_id = $2",
    [roomId],
  );
  if (!meta[0]) return notFound;
  const etag = `"${meta[0].sha}"`;
  if (etagMatches(ifNoneMatch, etag)) return { ok: true, value: { kind: "not_modified", etag } };
  const { rows } = await orgQuery<{ bytes: Buffer }>(
    db,
    scope,
    "select bytes from room_plan_image where org_id = $1 and room_id = $2",
    [roomId],
  );
  if (!rows[0]) return notFound;
  return { ok: true, value: { kind: "bytes", bytes: rows[0].bytes, mime: meta[0].mime, etag } };
}

export type PlanImageForAi = {
  version: number;
  mediaType: "image/png" | "image/jpeg";
  width: number;
  height: number;
  sha256: Buffer;
  bytes: Buffer;
};

/**
 * LAY-08 phase 2: the room's plan image for an AI run, only when its `version` is the one asked for (else null: no
 * image, another version, or another org's room). One statement, so bytes, sha256 and size come from one snapshot.
 * The bytes go to the provider only; callers never log or store them.
 */
export async function loadPlanImageForAi(
  db: Query,
  scope: OrgScope,
  roomId: string,
  version: number,
): Promise<PlanImageForAi | null> {
  const { rows } = await orgQuery<{
    version: number;
    mime: string;
    width: number;
    height: number;
    sha256: Buffer;
    bytes: Buffer;
  }>(
    db,
    scope,
    `select version, mime, width, height, sha256, bytes from room_plan_image
       where org_id = $1 and room_id = $2 and version = $3`,
    [roomId, version],
  );
  const r = rows[0];
  if (!r || (r.mime !== "image/png" && r.mime !== "image/jpeg")) return null;
  return {
    version: r.version,
    mediaType: r.mime,
    width: r.width,
    height: r.height,
    sha256: r.sha256,
    bytes: r.bytes,
  };
}

/**
 * Save the opacity (shared by the org's Admins, last write wins). `version` tracks the bytes, so it does not change
 * here; no audit row and no realtime notice (spec: opacity changes are not audited).
 */
export async function setPlanOpacity(
  db: Query,
  scope: OrgScope,
  roomId: string,
  opacity: number,
): Promise<PlanImageResult<PlanImageMeta>> {
  const { rows } = await orgQuery<PlanImageMeta>(
    db,
    scope,
    `update room_plan_image set opacity = $3::smallint
     where org_id = $1 and room_id = $2 returning ${META_COLUMNS}`,
    [roomId, opacity],
  );
  return rows[0] ? { ok: true, value: rows[0] } : notFound;
}

/** Remove a room's plan image and audit it. No image or another org's room is 404 with nothing written. */
export async function removePlanImage(
  pool: TxPool,
  scope: OrgScope,
  sub: string,
  roomId: string,
): Promise<PlanImageResult<null>> {
  try {
    await withTx(pool, async (c) => {
      const { rows } = await orgQuery<{ width: number; height: number; size_bytes: number }>(
        c,
        scope,
        `delete from room_plan_image where org_id = $1 and room_id = $2
         returning width, height, size_bytes`,
        [roomId],
      );
      if (!rows[0]) throw new Abort(notFound);
      await writeAudit(c, scope, {
        actorSub: sub,
        action: "room.plan_image_remove",
        entity: "room",
        entityId: roomId,
        meta: { width: rows[0].width, height: rows[0].height, size: rows[0].size_bytes },
      });
    });
    return { ok: true, value: null };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    throw err;
  }
}

/** Metadata for the editor's room read; never selects `bytes`. */
export async function readPlanImageMeta(
  c: Query,
  scope: OrgScope,
  roomId: string,
): Promise<PlanImageMeta | null> {
  const { rows } = await orgQuery<PlanImageMeta>(
    c,
    scope,
    `select ${META_COLUMNS} from room_plan_image where org_id = $1 and room_id = $2`,
    [roomId],
  );
  return rows[0] ?? null;
}
