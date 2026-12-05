import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { setArtDirAllowed, setArtRoleUsed } from "@/lib/seat-sets/art";
import type { SeatSetArtRole, SeatSetDto, SeatSetMode } from "@/lib/seat-sets/types";
import type { Direction } from "@/lib/sprites/types";
import { parsePng } from "@/lib/validate/png";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import {
  IMAGE_DRIVE_ERROR,
  IMAGE_NOT_FOUND,
  etagMatches,
  mapDriveFailure,
  useDrive,
  type DriveGetter,
  type ImageGet,
  type ImageRefusal,
} from "@/server/drive/image-flow";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { discardSeatSetFiles } from "./drive-cleanup";
import { COLS, loadSetArt, toDto, withArt, type Row } from "./seat-sets";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type SeatSetArtDb = TxPool & Query;

export type SeatSetArtRefusal = ImageRefusal | { ok: false; status: 422; code: "not_allowed" };
export type SeatSetArtResult<T> = { ok: true; value: T } | SeatSetArtRefusal;

const EVENT = "seat_set_image_drive";
const notFound = IMAGE_NOT_FOUND;
const notAllowed: SeatSetArtRefusal = { ok: false, status: 422, code: "not_allowed" };
const changed: SeatSetArtRefusal = { ok: false, status: 409, code: "image_changed" };

type SetKeys = { mode: SeatSetMode; desk_key: string | null; chair_key: string | null };

/** The role is used by the set's mode and the direction is one its item allows. */
const roleOk = (s: SetKeys, role: SeatSetArtRole, dir: Direction): boolean =>
  setArtRoleUsed(s.mode, role) && setArtDirAllowed(role === "desk" ? s.desk_key : s.chair_key, dir);

const selectImage = (
  db: Query,
  scope: OrgScope,
  id: string,
  role: SeatSetArtRole,
  dir: Direction,
) =>
  orgQuery<SetKeys & { file: string | null; version: number }>(
    db,
    scope,
    `select s.mode, s.desk_key, s.chair_key, a.drive_file_id as file, coalesce(a.image_version, 0) as version
     from seat_sets s
     left join seat_set_art a on a.org_id = s.org_id and a.seat_set_id = s.id and a.role = $3 and a.dir = $4
     where s.org_id = $1 and s.id = $2`,
    [id, role, dir],
  );

/**
 * Admin sets the image of one role and direction. The PNG size was checked by the route (it depends on role and
 * direction only). No row lock is held across the Drive upload: one read-only select, upload, then one transaction:
 * the set row `for share` (blocks `updateSeatSet`), the rule re-checked, then a compare-and-set upsert of the art
 * row on its file id and version. A lost race gives 409 `image_changed` and the new file is deleted.
 */
export async function setSeatSetImage(
  db: SeatSetArtDb,
  drive: DriveGetter,
  scope: OrgScope,
  actorSub: string,
  id: string,
  role: SeatSetArtRole,
  dir: Direction,
  bytes: Uint8Array,
): Promise<SeatSetArtResult<SeatSetDto>> {
  const cur = (await selectImage(db, scope, id, role, dir)).rows[0];
  if (!cur) return notFound;
  if (!roleOk(cur, role, dir)) return notAllowed;

  let fileId: string;
  try {
    const up = await useDrive(drive).uploadOrgFile(scope.orgId, {
      name: `seatset-${id}-${role}-${dir}-${randomUUID()}.png`,
      mimeType: "image/png",
      bytes,
    });
    fileId = up.id;
  } catch (err) {
    return mapDriveFailure(err, "upload", EVENT);
  }

  let applied = false;
  let dto: SeatSetDto | null;
  try {
    dto = await withTx(db, async (c) => {
      const { rows: locked } = await orgQuery<SetKeys>(
        c,
        scope,
        `select mode, desk_key, chair_key from seat_sets where org_id = $1 and id = $2 for share`,
        [id],
      );
      if (!locked[0] || !roleOk(locked[0], role, dir)) return null;
      const { rows } = await orgQuery<{ image_version: number }>(
        c,
        scope,
        `insert into seat_set_art (org_id, seat_set_id, role, dir, drive_file_id, image_version)
         select o.org_id, $2::uuid, $3, $4, $5::text, 1 from (select $1::uuid as org_id) o where o.org_id = $1::uuid
         on conflict (org_id, seat_set_id, role, dir) do update
           set drive_file_id = excluded.drive_file_id, image_version = seat_set_art.image_version + 1, updated_at = now()
           where seat_set_art.drive_file_id is not distinct from $6::text and seat_set_art.image_version = $7
         returning image_version`,
        [id, role, dir, fileId, cur.file, cur.version],
      );
      if (!rows[0]) return null;
      applied = true;
      await writeAudit(c, scope, {
        actorSub,
        action: "seat_set.art_set",
        entity: "seat_set",
        entityId: id,
        meta: { role, dir, version: rows[0].image_version },
      });
      const { rows: set } = await orgQuery<Row>(
        c,
        scope,
        `select ${COLS} from seat_sets where org_id = $1 and id = $2`,
        [id],
      );
      return withArt(toDto(set[0]!), await loadSetArt(c, scope, [id]));
    });
  } catch (err) {
    // After the upsert ran, a failed audit insert or COMMIT has an unknown outcome: keep the file.
    if (applied) console.error(JSON.stringify({ event: "seat_set_drive_orphan", setId: id }));
    else await discardSeatSetFiles(drive, [fileId], id);
    throw err;
  }

  if (!dto) {
    await discardSeatSetFiles(drive, [fileId], id);
    return (await selectImage(db, scope, id, role, dir)).rows[0] ? changed : notFound;
  }
  await discardSeatSetFiles(drive, cur.file ? [cur.file] : [], id);
  return { ok: true, value: dto };
}

/**
 * Admin removes one role and direction's image: DB first, then a best-effort Drive delete. Works with Drive off.
 * Idempotent. No mode or direction check: an Admin can always clear stored art.
 */
export async function removeSeatSetImage(
  db: SeatSetArtDb,
  drive: DriveGetter,
  scope: OrgScope,
  actorSub: string,
  id: string,
  role: SeatSetArtRole,
  dir: Direction,
): Promise<SeatSetArtResult<null>> {
  const out = await withTx(db, async (c) => {
    const { rows: set } = await orgQuery(
      c,
      scope,
      `select 1 from seat_sets where org_id = $1 and id = $2 for share`,
      [id],
    );
    if (!set[0]) return { found: false, old: null };
    const { rows } = await orgQuery<{ file: string | null }>(
      c,
      scope,
      `select drive_file_id as file from seat_set_art
       where org_id = $1 and seat_set_id = $2 and role = $3 and dir = $4 for no key update`,
      [id, role, dir],
    );
    const old = rows[0]?.file ?? null;
    if (!old) return { found: true, old: null };
    const { rows: upd } = await orgQuery<{ version: number }>(
      c,
      scope,
      `update seat_set_art set drive_file_id = null, image_version = image_version + 1, updated_at = now()
       where org_id = $1 and seat_set_id = $2 and role = $3 and dir = $4 returning image_version as version`,
      [id, role, dir],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "seat_set.art_remove",
      entity: "seat_set",
      entityId: id,
      meta: { role, dir, version: upd[0]!.version },
    });
    return { found: true, old };
  });
  if (!out.found) return notFound;
  await discardSeatSetFiles(drive, out.old ? [out.old] : [], id);
  return { ok: true, value: null };
}

/** ETag of one image. A short org hash keeps it org-specific without exposing the org id. */
export function seatSetArtEtag(
  scope: OrgScope,
  id: string,
  role: SeatSetArtRole,
  dir: Direction,
  version: number,
): string {
  const org = createHash("sha256").update(scope.orgId).digest("hex").slice(0, 12);
  return `"set-${id}-${role}-${dir}-${version}-${org}"`;
}

/** Any member loads one image. A matching If-None-Match answers before any Drive call. Never writes. */
export async function getSeatSetImage(
  db: Query,
  drive: DriveGetter,
  scope: OrgScope,
  id: string,
  role: SeatSetArtRole,
  dir: Direction,
  ifNoneMatch: string | null,
): Promise<SeatSetArtResult<ImageGet>> {
  const { rows } = await orgQuery<{ file: string | null; version: number }>(
    db,
    scope,
    `select drive_file_id as file, image_version as version from seat_set_art
     where org_id = $1 and seat_set_id = $2 and role = $3 and dir = $4`,
    [id, role, dir],
  );
  const row = rows[0];
  if (!row?.file) return notFound;
  const etag = seatSetArtEtag(scope, id, role, dir, row.version);
  if (etagMatches(ifNoneMatch, etag)) return { ok: true, value: { kind: "not_modified", etag } };
  try {
    const f = await useDrive(drive).getFile(row.file);
    if (!parsePng(f.bytes).ok) {
      console.error(JSON.stringify({ event: EVENT, op: "get", code: "invalid_png" }));
      return IMAGE_DRIVE_ERROR;
    }
    return { ok: true, value: { kind: "bytes", bytes: f.bytes, etag } };
  } catch (err) {
    return mapDriveFailure(err, "get", EVENT);
  }
}
