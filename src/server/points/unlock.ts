import "server-only";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readMemberBalance } from "@/server/points/balance";
import { POINTS_OFF, type PointsOff } from "@/server/points/history";
import { findLedgerRowByKey, insertLedgerRow } from "@/server/points/ledger";
import { readPointsSettings } from "@/server/points/settings";
import { ISO } from "@/server/requests/requests";
import { ITEM_COLS, type ItemRow } from "@/server/wardrobe/wardrobe";
import {
  unlockRefusal,
  type OwnedItemsDto,
  type ShopState,
  type UnlockResponse,
} from "@/lib/points/shop";
import type { UnlockInput } from "@/lib/validate/points";

/*
 * PTS-09 purchase path. Locks, in this order only:
 *   1. the member row `for no key update`: serialises this member's unlocks (so the balance read below cannot be
 *      overspent by a parallel unlock) and conflicts with the look save's `for update`, while the earn paths'
 *      `for key share` still run;
 *   2. the item row `for share`: blocks the Admin price edit's `for update` until this transaction ends, so the debit
 *      equals the price the member was refused or accepted on.
 * Never the option catalog lock. Admin edit = catalog -> item; look save = catalog -> member; unlock = member -> item:
 * no cycle.
 * The guarantee: purchases cannot overspend the balance. An Admin reversal may still take the balance below zero later
 * (PTS-03, OQ-149); that is not an unlock concern.
 */

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Ctx = { sub: string; access: "member" | "super_admin" };

export type UnlockResult =
  | { ok: true; status: 201 | 200; value: UnlockResponse }
  | PointsOff
  | { ok: false; status: 422; code: "no_linked_member" | "member_not_assignable" }
  | { ok: false; status: 422; code: "not_allowed" | "not_enough_points" }
  | { ok: false; status: 409; code: "not_allowed" | "already_unlocked" | "price_changed" }
  | { ok: false; status: 404; code: "not_found" };

const NO_LINKED_MEMBER = { ok: false, status: 422, code: "no_linked_member" } as const;

type UnlockRow = { item_id: string; unlocked_at: string };

export async function unlockItem(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx,
  itemId: string,
  input: UnlockInput,
): Promise<UnlockResult> {
  return withTx(pool, async (c): Promise<UnlockResult> => {
    if (ctx.access === "super_admin") return NO_LINKED_MEMBER;
    const { rows: found } = await orgQuery<{
      id: string;
      status: string;
      left_org_at: unknown;
      removal_requested_at: unknown;
    }>(
      c,
      scope,
      `select id, status, left_org_at, removal_requested_at from members
       where org_id = $1 and sub = $2 for no key update`,
      [ctx.sub],
    );
    const me = found[0];
    if (!me) return NO_LINKED_MEMBER;
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;

    const prior = await findLedgerRowByKey(c, scope, me.id, "purchase", input.requestId);
    if (prior) {
      const { rows } = await orgQuery<UnlockRow>(
        c,
        scope,
        `select item_id, to_char(unlocked_at at time zone 'UTC', ${ISO}) as unlocked_at
         from wardrobe_unlocks where org_id = $1 and ledger_id = $2`,
        [prior.id],
      );
      const first = rows[0];
      if (!first || first.item_id !== itemId)
        return { ok: false, status: 409, code: "not_allowed" };
      return {
        ok: true,
        status: 200,
        value: {
          unlock: { itemId, price: -prior.amount, unlockedAt: first.unlocked_at },
          spend: (await readMemberBalance(c, scope, me.id)).spend,
        },
      };
    }

    if (me.status !== "active" || me.left_org_at !== null || me.removal_requested_at !== null) {
      return { ok: false, status: 422, code: "member_not_assignable" };
    }
    const { rows: items } = await orgQuery<ItemRow>(
      c,
      scope,
      `select ${ITEM_COLS} from wardrobe_items where org_id = $1 and id = $2 for share`,
      [itemId],
    );
    const item = items[0];
    if (!item) return { ok: false, status: 404, code: "not_found" };

    const { rows: owned } = await orgQuery(
      c,
      scope,
      "select 1 from wardrobe_unlocks where org_id = $1 and member_id = $2 and item_id = $3",
      [me.id, itemId],
    );
    const spend = (await readMemberBalance(c, scope, me.id)).spend;
    const refusal = unlockRefusal({
      owned: owned.length > 0,
      hidden: item.hidden,
      price: item.price,
      spend,
      expectedPrice: input.expectedPrice,
    });
    if (refusal === "already_unlocked" || refusal === "price_changed") {
      return { ok: false, status: 409, code: refusal };
    }
    if (refusal) return { ok: false, status: 422, code: refusal };
    const price = item.price as number;

    const led = await insertLedgerRow(c, scope, {
      memberId: me.id,
      amount: -price,
      source: "purchase",
      ref: input.requestId,
      reason: item.name,
      actor: ctx.sub,
    });
    if (!led.inserted) throw new Error("unlock: ledger insert conflict");
    const { rows: ins } = await orgQuery<{ unlocked_at: string }>(
      c,
      scope,
      `insert into wardrobe_unlocks (org_id, member_id, item_id, ledger_id)
       select o.org_id, $2::uuid, $3::uuid, $4::uuid
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       returning to_char(unlocked_at at time zone 'UTC', ${ISO}) as unlocked_at`,
      [me.id, itemId, led.row.id],
    );
    return {
      ok: true,
      status: 201,
      value: {
        unlock: { itemId, price, unlockedAt: ins[0].unlocked_at },
        spend: (await readMemberBalance(c, scope, me.id)).spend,
      },
    };
  });
}

/** The caller's unlocked item ids, oldest first, hidden or repriced items included. `[]` without a member row. */
export async function listOwnUnlockedItemIds(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
): Promise<OwnedItemsDto> {
  if (ctx.access === "super_admin") return { itemIds: [] };
  const { rows } = await orgQuery<{ item_id: string }>(
    db,
    scope,
    `select u.item_id from wardrobe_unlocks u join members m on m.org_id = u.org_id and m.id = u.member_id
     where u.org_id = $1 and m.sub = $2 order by u.unlocked_at, u.id`,
    [ctx.sub],
  );
  return { itemIds: rows.map((r) => r.item_id) };
}

/** What the look save needs: points on/off, the member's unlocks and (points on only) the priced items. */
export async function readLookShopState(
  c: Db,
  scope: OrgScope,
  memberId: string,
): Promise<ShopState> {
  const pointsEnabled = (await readPointsSettings(c, scope)).enabled;
  const { rows: owned } = await orgQuery<{ item_id: string }>(
    c,
    scope,
    "select item_id from wardrobe_unlocks where org_id = $1 and member_id = $2",
    [memberId],
  );
  const prices = new Map<string, number>();
  if (pointsEnabled) {
    const { rows } = await orgQuery<{ id: string; price: number }>(
      c,
      scope,
      "select id, price from wardrobe_items where org_id = $1 and price is not null",
    );
    for (const r of rows) prices.set(r.id, r.price);
  }
  return { pointsEnabled, owned: new Set(owned.map((r) => r.item_id)), prices };
}
