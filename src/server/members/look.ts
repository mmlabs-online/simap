import "server-only";
import { lockedLookKey, withOwnedVisible } from "@/lib/points/shop";
import { parseStoredLookV2, refusedKey, wornRefs } from "@/lib/character-look/refs";
import { LOOK_V2_KEYS, type LookOptions, type PixelLookV2 } from "@/lib/character-look/types";
import { writeAudit } from "@/server/audit/write";
import { lockOptionCatalog } from "@/server/character-options/edit";
import { readLookOptions } from "@/server/character-options/look-options";
import { withTx, type TxClient } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { grantProfileCompleteIfMet } from "@/server/points/auto";
import { readLookShopState } from "@/server/points/unlock";
import type { Db } from "./members";

export type LookRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 403; code: "member_deactivated" }
  | { ok: false; status: 422; code: "not_allowed" }
  | { ok: false; status: 422; code: "item_locked" };
export type LookOutcome<T> = { ok: true; value: T } | LookRefusal;

export const notFound = { ok: false, status: 404, code: "not_found" } as const;
export const deactivated = { ok: false, status: 403, code: "member_deactivated" } as const;
export const notAllowed = { ok: false, status: 422, code: "not_allowed" } as const;
export const itemLocked = { ok: false, status: 422, code: "item_locked" } as const;

/** Thrown inside a transaction to roll it back (including the seed safety net) and answer with a refusal. */
export class LookAbort extends Error {
  constructor(readonly refusal: LookRefusal) {
    super("abort");
  }
}

export type LookLock = {
  memberId: string;
  opts: LookOptions;
  /** What the member wears now, per key (the stored v2). */
  worn: Partial<PixelLookV2>;
};

/**
 * One transaction for a look write that checks option rows: the org's catalog lock first (lock order: seed, catalog,
 * option rows, member row), then the member row, then the options. A refusal rolls everything back.
 */
export async function withLookLock<T>(
  pool: Db,
  scope: OrgScope,
  sub: string,
  fn: (c: TxClient, lock: LookLock) => Promise<T>,
): Promise<LookOutcome<T>> {
  try {
    const value = await withTx(pool, async (c) => {
      await lockOptionCatalog(c, scope);
      const { rows } = await orgQuery<{
        id: string;
        status: string;
        pixel_look_v2: unknown;
      }>(
        c,
        scope,
        "select id, status, pixel_look_v2 from members where org_id = $1 and sub = $2 for update",
        [sub],
      );
      const me = rows[0];
      if (!me) throw new LookAbort(notFound);
      if (me.status === "deactivated") throw new LookAbort(deactivated);
      const opts = await readLookOptions(c, scope);
      return fn(c, {
        memberId: me.id,
        opts,
        worn: wornRefs(me.pixel_look_v2, null, opts),
      });
    });
    return { ok: true, value };
  } catch (err) {
    if (err instanceof LookAbort) return err.refusal;
    throw err;
  }
}

/** The caller's own stored look as refs (null = derived). */
export async function getOwnLook(
  db: Db,
  scope: OrgScope,
  sub: string,
): Promise<LookOutcome<PixelLookV2 | null>> {
  const { rows } = await orgQuery<{ pixel_look_v2: unknown }>(
    db,
    scope,
    "select pixel_look_v2 from members where org_id = $1 and sub = $2",
    [sub],
  );
  const me = rows[0];
  if (!me) return notFound;
  return { ok: true, value: parseStoredLookV2(me.pixel_look_v2) };
}

/** Saves the caller's own look; every ref must be a row of the org, visible or already worn. Audits only a change. */
export function saveOwnLook(
  db: Db,
  scope: OrgScope,
  sub: string,
  look: PixelLookV2,
): Promise<LookOutcome<PixelLookV2>> {
  return withLookLock(db, scope, sub, async (c, { memberId, opts, worn }) => {
    // PTS-09: an unlocked item stays wearable when hidden; a priced, unowned, unworn item is locked (points on).
    const shop = await readLookShopState(c, scope, memberId);
    if (refusedKey(look, worn, withOwnedVisible(opts, shop.owned), LOOK_V2_KEYS) !== null) {
      throw new LookAbort(notAllowed);
    }
    if (lockedLookKey(look, worn, shop) !== null) throw new LookAbort(itemLocked);
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `update members set pixel_look_v2 = $3::jsonb, updated_at = now()
       where org_id = $1 and sub = $2 and pixel_look_v2 is distinct from $3::jsonb returning id`,
      [sub, JSON.stringify(look)],
    );
    if (rows[0]) {
      await writeAudit(c, scope, {
        actorSub: sub,
        action: "member.update",
        entity: "member",
        entityId: memberId,
        meta: { fields: ["pixelLook"], self: true, look },
      });
    }
    await grantProfileCompleteIfMet(c, scope, memberId);
    return look;
  });
}

/** Clears the stored look (back to the look derived from the member id); audits only a change. */
export async function resetOwnLook(
  db: Db,
  scope: OrgScope,
  sub: string,
): Promise<LookOutcome<null>> {
  try {
    await withTx(db, async (c) => {
      const { rows: found } = await orgQuery<{ id: string; status: string }>(
        c,
        scope,
        "select id, status from members where org_id = $1 and sub = $2 for update",
        [sub],
      );
      const me = found[0];
      if (!me) throw new LookAbort(notFound);
      if (me.status === "deactivated") throw new LookAbort(deactivated);
      const { rows } = await orgQuery<{ id: string }>(
        c,
        scope,
        `update members set pixel_look_v2 = null, updated_at = now()
         where org_id = $1 and sub = $2 and pixel_look_v2 is not null
         returning id`,
        [sub],
      );
      if (rows[0]) {
        await writeAudit(c, scope, {
          actorSub: sub,
          action: "member.update",
          entity: "member",
          entityId: me.id,
          meta: { fields: ["pixelLook"], self: true, look: null },
        });
      }
    });
    return { ok: true, value: null };
  } catch (err) {
    if (err instanceof LookAbort) return err.refusal;
    throw err;
  }
}
