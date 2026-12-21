import "server-only";
import { withTx, type TxPool } from "@/server/db/tx";
import { writeAudit } from "@/server/audit/write";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { readMemberBalance } from "@/server/points/balance";
import { POINTS_OFF, type PointsOff } from "@/server/points/history";
import { insertLedgerRow } from "@/server/points/ledger";
import { readPointsSettings } from "@/server/points/settings";
import { ISO } from "@/server/requests/requests";
import { giftRefusal, type GiftSendResponse } from "@/lib/points/gifts";
import { giftReceived } from "@/lib/notifications/build";
import type { GiftInput } from "@/lib/validate/points";

/*
 * PTS-16 cookie gift. Locks, in this order only:
 *   1. the sender's member row `for no key update`: the same lock as unlock, the music charge and the lottery buy, so a
 *      gift serialises with every other spend of the sender and the balance read below cannot be overspent;
 *   2. the recipient's member row `for key share`: compatible with `for no key update`, so A->B and B->A in parallel
 *      cannot deadlock and the recipient's own spends are not blocked.
 * Every refusal comes before the first write (R7). The message is never logged and is not in the audit meta (R3).
 */

type Ctx = { sub: string; access: "member" | "super_admin" };

export type GiftResult =
  | { ok: true; status: 201 | 200; value: GiftSendResponse }
  | PointsOff
  | { ok: false; status: 422; code: "no_linked_member" | "member_not_assignable" }
  | { ok: false; status: 422; code: "self_gift" | "not_found" | "not_enough_points" }
  | { ok: false; status: 409; code: "not_allowed" };

const NO_LINKED_MEMBER = { ok: false, status: 422, code: "no_linked_member" } as const;

type MemberRow = {
  id: string;
  display_name: string | null;
  status: string;
  left_org_at: unknown;
  removal_requested_at: unknown;
};
type GiftRow = {
  from_member_id: string;
  to_member_id: string;
  to_name: string | null;
  amount: number;
  message: string | null;
  created_at: string;
};

const notActive = (m: Pick<MemberRow, "status" | "left_org_at" | "removal_requested_at">) =>
  m.status !== "active" || m.left_org_at !== null || m.removal_requested_at !== null;

const MEMBER_COLUMNS = "id, display_name, status, left_org_at, removal_requested_at";

export async function sendGift(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx,
  input: GiftInput,
): Promise<GiftResult> {
  return withTx(pool, async (c): Promise<GiftResult> => {
    let sender: MemberRow | undefined;
    if (ctx.access !== "super_admin") {
      const { rows } = await orgQuery<MemberRow>(
        c,
        scope,
        `select ${MEMBER_COLUMNS} from members where org_id = $1 and sub = $2 for no key update`,
        [ctx.sub],
      );
      sender = rows[0];
    }
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
    if (!sender) return NO_LINKED_MEMBER;
    const me = sender;

    const replay = async (): Promise<GiftResult | null> => {
      const { rows } = await orgQuery<GiftRow>(
        c,
        scope,
        `select g.from_member_id, g.to_member_id, t.display_name as to_name, g.amount, g.message,
                to_char(g.created_at at time zone 'UTC', ${ISO}) as created_at
         from cookie_gifts g join members t on t.org_id = g.org_id and t.id = g.to_member_id
         where g.org_id = $1 and g.id = $2`,
        [input.requestId],
      );
      const prior = rows[0];
      if (!prior) return null;
      if (prior.from_member_id !== me.id) return { ok: false, status: 409, code: "not_allowed" };
      return {
        ok: true,
        status: 200,
        value: {
          gift: {
            id: input.requestId,
            to: { id: prior.to_member_id, displayName: prior.to_name ?? "" },
            amount: prior.amount,
            message: prior.message,
            createdAt: prior.created_at,
          },
          spend: (await readMemberBalance(c, scope, me.id)).spend,
        },
      };
    };
    const first = await replay();
    if (first) return first;

    if (notActive(me)) return { ok: false, status: 422, code: "member_not_assignable" };
    if (input.memberId === me.id) return { ok: false, status: 422, code: "self_gift" };

    const { rows: found } = await orgQuery<MemberRow>(
      c,
      scope,
      `select ${MEMBER_COLUMNS} from members where org_id = $1 and id = $2 for key share`,
      [input.memberId],
    );
    const to = found[0];
    const spend = (await readMemberBalance(c, scope, me.id)).spend;
    const refusal = giftRefusal({
      senderId: me.id,
      recipientId: input.memberId,
      recipient: to ? { active: !notActive(to) } : null,
      amount: input.amount,
      spend,
    });
    if (refusal) return { ok: false, status: 422, code: refusal };
    const recipient = to as MemberRow;

    const ins = await orgQuery<{ created_at: string }>(
      c,
      scope,
      `insert into cookie_gifts (org_id, id, from_member_id, to_member_id, amount, message)
       select o.org_id, $2::uuid, $3::uuid, $4::uuid, $5::int, $6::text
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id, id) do nothing
       returning to_char(created_at at time zone 'UTC', ${ISO}) as created_at`,
      [input.requestId, me.id, recipient.id, input.amount, input.message],
    );
    if (ins.rows.length === 0) {
      // A parallel send by another sender took the id; the replay lookup now answers 409.
      const again = await replay();
      if (again) return again;
      throw new Error("gift: insert conflict without a row");
    }
    const sent = await insertLedgerRow(c, scope, {
      memberId: me.id,
      amount: -input.amount,
      source: "gift_sent",
      ref: input.requestId,
      reason: input.message,
      actor: ctx.sub,
    });
    const received = await insertLedgerRow(c, scope, {
      memberId: recipient.id,
      amount: input.amount,
      source: "gift_received",
      ref: input.requestId,
      reason: input.message,
      actor: ctx.sub,
    });
    if (!sent.inserted || !received.inserted) throw new Error("gift: ledger insert conflict");
    await writeAudit(c, scope, {
      actorSub: ctx.sub,
      action: "points.gift",
      entity: "cookie_gifts",
      entityId: input.requestId,
      meta: { toMemberId: recipient.id, amount: input.amount },
    });
    await writeNotifications(c, scope, ctx.sub, [
      giftReceived(recipient.id, received.row.id, {
        amount: input.amount,
        sender: me.display_name,
        message: input.message,
      }),
    ]);
    return {
      ok: true,
      status: 201,
      value: {
        gift: {
          id: input.requestId,
          to: { id: recipient.id, displayName: recipient.display_name ?? "" },
          amount: input.amount,
          message: input.message,
          createdAt: ins.rows[0].created_at,
        },
        spend: spend - input.amount,
      },
    };
  });
}
