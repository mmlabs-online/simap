import "server-only";
import { refusedKey, v1Refs } from "@/lib/character-look/refs";
import { parsePixelLook, type PixelLook } from "@/lib/sprites/pixel-look";
import { writeAudit } from "@/server/audit/write";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import {
  LookAbort,
  notAllowed,
  notFound,
  resetOwnLook,
  withLookLock,
  type LookRefusal,
} from "./look";
import type { Db } from "./members";

export type LookResult = { ok: true; value: PixelLook | null } | LookRefusal;

/** The caller's own stored look (null = derived). No member row is a 404; nothing is created here. */
export async function getOwnPixelLook(db: Db, scope: OrgScope, sub: string): Promise<LookResult> {
  const { rows } = await orgQuery<{ pixel_look: unknown }>(
    db,
    scope,
    "select pixel_look from members where org_id = $1 and sub = $2",
    [sub],
  );
  return rows[0] ? { ok: true, value: parsePixelLook(rows[0].pixel_look) } : notFound;
}

/**
 * Legacy route (index form, kept for old cached clients): sets the caller's own look, or with null resets both stored
 * forms. The four chosen rows must be visible or already worn, like the reference form; one audit row only on change.
 */
export async function setOwnPixelLook(
  db: Db,
  scope: OrgScope,
  sub: string,
  look: PixelLook | null,
): Promise<LookResult> {
  if (look === null) return resetOwnLook(db, scope, sub) as Promise<LookResult>;
  return withLookLock(db, scope, sub, async (c, { memberId, opts, worn }) => {
    const refs = v1Refs(look, opts);
    if (!refs || refusedKey(refs, worn, opts, ["skin", "hair", "style", "shirt"]) !== null) {
      throw new LookAbort(notAllowed);
    }
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `update members set pixel_look = $3::jsonb, pixel_look_v2 = null, updated_at = now()
       where org_id = $1 and sub = $2
         and (pixel_look is distinct from $3::jsonb or pixel_look_v2 is not null) returning id`,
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
    return look;
  });
}
