import "server-only";
import { randomUUID } from "node:crypto";
import type { ApiErrorCode } from "@/lib/api/error";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { parsePng } from "@/lib/validate/png";
import { validateWardrobeSheet } from "@/lib/validate/wardrobe-sheet";
import type { WardrobeCreateValue } from "@/lib/validate/wardrobe-upload";
import {
  isUploadSlot,
  WARDROBE_LIMITS,
  type UploadSlot,
  type WardrobeItemDto,
} from "@/lib/wardrobe/types";
import { writeAudit } from "@/server/audit/write";
import { Abort, inTx, refuse, type Db as TxDb } from "@/server/character-options/edit";
import {
  IMAGE_DRIVE_ERROR,
  IMAGE_NOT_FOUND,
  etagMatches,
  mapDriveFailure,
  useDrive,
  type DriveGetter,
  type ImageGet,
} from "@/server/drive/image-flow";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { decodePng } from "@/server/sprites/decode";
import { ITEM_COLS, itemToDto, type ItemRow } from "./wardrobe";

export type SheetRefusal = {
  ok: false;
  status: 404 | 409 | 422 | 502 | 503;
  code: ApiErrorCode;
  /** Labels of the offending template cells (`missing_frame`, `background_not_transparent`). */
  cells?: string[];
};
export type Db = TxDb & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type SheetResult<T> = { ok: true; value: T } | SheetRefusal;
export type SheetCheck = { ok: true } | (SheetRefusal & { status: 422 });

export type { DriveGetter, ImageGet };

const log = (entry: Record<string, unknown>) => console.error(JSON.stringify(entry));
const imageChanged: SheetRefusal = { ok: false, status: 409, code: "image_changed" };
const notPng: SheetCheck = { ok: false, status: 422, code: "image_not_png" };

/**
 * Pure checks of an uploaded sheet (VIS-07): PNG structure (no APNG), the slot's template size, decode, then the
 * GAME-021 validator. Makes no DB or Drive call.
 */
export function checkSheetBytes(
  bytes: Uint8Array,
  slot: UploadSlot,
  recolourable: boolean,
): SheetCheck {
  const png = parsePng(bytes);
  if (!png.ok) return notPng;
  const tpl = wardrobeTemplate(slot);
  if (png.width !== tpl.width || png.height !== tpl.height) {
    return { ok: false, status: 422, code: "image_bad_size" };
  }
  const img = decodePng(bytes, tpl);
  if (!img.ok) return notPng;
  const r = validateWardrobeSheet({
    slot,
    recolourable,
    width: img.width,
    height: img.height,
    data: img.data,
  });
  if (r.ok) return r;
  return {
    ok: false,
    status: 422,
    code: r.code === "wrong_size" ? "image_bad_size" : r.code,
    ...(r.cells && { cells: r.cells }),
  };
}

/** Best-effort delete of a Drive file the DB did not take. Never throws; a failure leaves an orphan (logged). */
export async function discardSheetFile(
  drive: DriveGetter,
  fileId: string,
  itemId: string,
): Promise<void> {
  try {
    await useDrive(drive).deleteFile(fileId);
  } catch {
    log({ event: "wardrobe_drive_orphan", itemId });
  }
}

const countSlot = (db: { query: Db["query"] }, scope: OrgScope, slot: UploadSlot) =>
  orgQuery<{ n: number }>(
    db,
    scope,
    "select count(*)::int as n from wardrobe_items where org_id = $1 and slot = $2",
    [slot],
  );

/**
 * Admin creates an uploaded item (VIS-07, D137). Order: unlocked cap pre-check, Drive upload (no lock held), then one
 * transaction (org lock, cap re-check, insert at version 1, audit row with the licence confirmation). A refused or
 * failed transaction deletes the new file; an unknown COMMIT outcome keeps it and logs an orphan.
 */
export async function createWardrobeItem(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  actorSub: string,
  v: WardrobeCreateValue,
  bytes: Uint8Array,
): Promise<SheetResult<WardrobeItemDto>> {
  const atCap = (n: number) => n >= WARDROBE_LIMITS.perSlot;
  if (atCap((await countSlot(db, scope, v.slot)).rows[0]!.n)) return refuse(409, "option_limit");

  const id = randomUUID();
  let fileId: string;
  try {
    const up = await useDrive(drive).uploadOrgFile(scope.orgId, {
      name: `wardrobe-${id}-${randomUUID()}.png`,
      mimeType: "image/png",
      bytes,
    });
    fileId = up.id;
  } catch (err) {
    return mapDriveFailure(err, "upload", "wardrobe_sheet_drive");
  }

  let applied = false;
  let res;
  try {
    res = await inTx(db, scope, async (c) => {
      if (atCap((await countSlot(c, scope, v.slot)).rows[0]!.n)) {
        throw new Abort(refuse(409, "option_limit"));
      }
      const { rows } = await orgQuery<ItemRow>(
        c,
        scope,
        `insert into wardrobe_items
           (id, org_id, slot, builtin_key, image_drive_file_id, image_version, name, hair_mode, recolourable, sort)
         select $2, o.org_id, $3, null, $4, 1, $5, $6, $7,
           (select coalesce(max(sort), -1) + 1 from wardrobe_items where org_id = $1 and slot = $3)
         from (select $1::uuid as org_id) o where o.org_id = $1::uuid
         returning ${ITEM_COLS}`,
        [id, v.slot, fileId, v.name, v.hairMode, v.recolourable],
      );
      applied = true;
      await writeAudit(c, scope, {
        actorSub,
        action: "wardrobe_item.create",
        entity: "wardrobe_item",
        entityId: id,
        meta: {
          slot: v.slot,
          recolourable: v.recolourable,
          hairMode: v.hairMode,
          version: 1,
          bytes: bytes.byteLength,
          licenceConfirmed: true,
        },
      });
      return itemToDto(rows[0]!);
    });
  } catch (err) {
    // After the insert ran, a failed audit insert or COMMIT has an unknown outcome: keep the file.
    if (applied) log({ event: "wardrobe_drive_orphan", itemId: id });
    else await discardSheetFile(drive, fileId, id);
    throw err;
  }
  if (res.ok) return res;
  await discardSheetFile(drive, fileId, id);
  return res;
}

/** Any member of the org loads an uploaded item's sheet (hidden items too, D-H). A matching ETag answers before Drive. */
export async function getWardrobeSheet(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  id: string,
  ifNoneMatch: string | null,
): Promise<SheetResult<ImageGet>> {
  const { rows } = await orgQuery<{ image_drive_file_id: string | null; image_version: number }>(
    db,
    scope,
    "select image_drive_file_id, image_version from wardrobe_items where org_id = $1 and id = $2",
    [id],
  );
  const row = rows[0];
  if (!row?.image_drive_file_id) return IMAGE_NOT_FOUND;
  const etag = `"${id}-${row.image_version}"`;
  if (etagMatches(ifNoneMatch, etag)) return { ok: true, value: { kind: "not_modified", etag } };
  try {
    const f = await useDrive(drive).getFile(row.image_drive_file_id);
    if (!parsePng(f.bytes).ok) {
      log({ event: "wardrobe_sheet_drive", op: "get", code: "invalid_png" });
      return IMAGE_DRIVE_ERROR;
    }
    return { ok: true, value: { kind: "bytes", bytes: f.bytes, etag } };
  } catch (err) {
    return mapDriveFailure(err, "get", "wardrobe_sheet_drive");
  }
}

type ReplaceCur = {
  slot: UploadSlot;
  builtin_key: string | null;
  recolourable: boolean;
  image_drive_file_id: string | null;
};

const selectReplaceCur = (db: Db, scope: OrgScope, id: string) =>
  orgQuery<ReplaceCur>(
    db,
    scope,
    "select slot, builtin_key, recolourable, image_drive_file_id from wardrobe_items where org_id = $1 and id = $2",
    [id],
  );

/**
 * Admin replaces an uploaded item's sheet (VIS-07, D137). The slot and `recolourable` cannot change: the sheet is checked
 * against the stored row. Order: org-scoped read (404, builtin 422), sheet check, Drive upload (no lock held), then one
 * compare-and-set transaction (version + 1, audit). A lost race gives 409 `image_changed` and the new file is deleted;
 * the old file is deleted best-effort after commit.
 */
export async function replaceWardrobeSheet(
  db: Db,
  drive: DriveGetter,
  scope: OrgScope,
  actorSub: string,
  id: string,
  bytes: Uint8Array,
): Promise<SheetResult<WardrobeItemDto>> {
  const cur = (await selectReplaceCur(db, scope, id)).rows[0];
  if (!cur) return IMAGE_NOT_FOUND;
  if (cur.builtin_key !== null) return { ok: false, status: 422, code: "not_allowed" };
  if (!isUploadSlot(cur.slot)) return { ok: false, status: 422, code: "not_allowed" };
  const old = cur.image_drive_file_id;
  if (!old) return IMAGE_NOT_FOUND;
  const check = checkSheetBytes(bytes, cur.slot, cur.recolourable);
  if (!check.ok) return check;

  let fileId: string;
  try {
    const up = await useDrive(drive).uploadOrgFile(scope.orgId, {
      name: `wardrobe-${id}-${randomUUID()}.png`,
      mimeType: "image/png",
      bytes,
    });
    fileId = up.id;
  } catch (err) {
    return mapDriveFailure(err, "upload", "wardrobe_sheet_drive");
  }

  let applied = false;
  let res;
  try {
    res = await inTx(db, scope, async (c) => {
      const { rows } = await orgQuery<ItemRow>(
        c,
        scope,
        `update wardrobe_items
         set image_drive_file_id = $3, image_version = image_version + 1, updated_at = now()
         where org_id = $1 and id = $2 and builtin_key is null and image_drive_file_id = $4
         returning ${ITEM_COLS}`,
        [id, fileId, old],
      );
      if (!rows[0]) return null;
      applied = true;
      await writeAudit(c, scope, {
        actorSub,
        action: "wardrobe_item.sheet_replace",
        entity: "wardrobe_item",
        entityId: id,
        meta: {
          slot: cur.slot,
          recolourable: cur.recolourable,
          version: rows[0].image_version,
          bytes: bytes.byteLength,
          licenceConfirmed: true,
        },
      });
      return itemToDto(rows[0]);
    });
  } catch (err) {
    // After the update ran, a failed audit insert or COMMIT has an unknown outcome: keep the file.
    if (applied) log({ event: "wardrobe_drive_orphan", itemId: id });
    else await discardSheetFile(drive, fileId, id);
    throw err;
  }
  if (!res.ok || !res.value) {
    await discardSheetFile(drive, fileId, id);
    if (!res.ok) return res;
    return (await selectReplaceCur(db, scope, id)).rows[0] ? imageChanged : IMAGE_NOT_FOUND;
  }
  await discardSheetFile(drive, old, id);
  return { ok: true, value: res.value };
}
