import "server-only";
import {
  advance,
  publicChange,
  returnsOf,
  tableProblem,
  type Hand,
  type Table,
} from "@/lib/xidach/phases";
import type { Card } from "@/lib/xidach/rules";
import type { TxClient } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { insertLedgerRow } from "@/server/points/ledger";
import { notifyRoom } from "@/server/realtime/notify";
import { shuffledDeck } from "./shuffle";
import type { RoundRow } from "./store";
import { XidachFault } from "./tx";

/*
 * The only reader of the deck and the only writer of cards and results (GAM-17). Every function runs in the caller's
 * transaction while the caller holds the round lock. Nothing thrown here holds a card.
 */

export type LoadedHand = { id: string; memberId: string };
export type Loaded = { table: Table; hands: Map<number, LoadedHand> };

function check(table: Table, betTotal: number): void {
  const problem = tableProblem(table, betTotal);
  if (problem) throw new XidachFault(problem, `xidach: bad table (${problem})`);
}

/**
 * The banker and the players `for key share`, in id order (two settlements cannot deadlock each other). Fits beside the
 * lock a spend holds.
 */
async function lockParticipants(
  c: TxClient,
  scope: OrgScope,
  m: RoundRow,
  hands: Loaded["hands"],
): Promise<void> {
  await orgQuery(
    c,
    scope,
    "select id from members where org_id = $1 and id = any($2::uuid[]) order by id for key share",
    [[m.banker_id, ...[...hands.values()].map((h) => h.memberId)]],
  );
}

/**
 * The table of a live or finished round. A dealt round that is not as it must be throws before anything is computed.
 * A betting round with hands locks its members here, before any shuffle: whether a lock is had must not depend on the
 * cards, or a deal that pays at once could fail and be drawn again.
 */
export async function loadTable(c: TxClient, scope: OrgScope, m: RoundRow): Promise<Loaded> {
  const { rows: rounds } = await orgQuery<{ deck: Card[] | null; banker_cards: Card[] }>(
    c,
    scope,
    "select deck, banker_cards from xidach_rounds where org_id = $1 and id = $2",
    [m.id],
  );
  const { rows: hands } = await orgQuery<Hand & { id: string; member_id: string }>(
    c,
    scope,
    `select id, member_id, seat, bet, cards, ended, result, amount from xidach_hands
     where org_id = $1 and round_id = $2 order by seat`,
    [m.id],
  );
  const table: Table = {
    status: m.status as Table["status"],
    bank: m.bank,
    deadlineAt: m.deadline_at?.getTime() ?? null,
    dealtAt: m.dealt_at?.getTime() ?? null,
    endedAt: m.ended_at?.getTime() ?? null,
    deck: rounds[0]!.deck,
    bankerCards: rounds[0]!.banker_cards,
    hands: hands.map(({ seat, bet, cards, ended, result, amount }) => ({
      seat,
      bet,
      cards,
      ended,
      result,
      amount,
    })),
  };
  if (table.status !== "betting") check(table, m.bet_total);
  const loaded = {
    table,
    hands: new Map(hands.map((h) => [h.seat, { id: h.id, memberId: h.member_id }])),
  };
  if (table.status === "betting" && hands.length > 0)
    await lockParticipants(c, scope, m, loaded.hands);
  return loaded;
}

/**
 * The returns of a finished round, once: the holds taken and the rows paid sum to 0, or nothing is written. Ids come
 * from the round and hand rows read under the round lock.
 */
async function pay(
  c: TxClient,
  scope: OrgScope,
  m: RoundRow,
  table: Table,
  hands: Loaded["hands"],
): Promise<void> {
  const returns = returnsOf(table);
  const rows = [
    ...returns.players.map(({ seat, amount }) => ({
      memberId: hands.get(seat)!.memberId,
      ref: hands.get(seat)!.id,
      amount,
    })),
    { memberId: m.banker_id, ref: m.id, amount: returns.banker },
  ];
  const memberIds = rows.map((r) => r.memberId);
  // Already held after a deal; taken here for a round dealt earlier.
  await lockParticipants(c, scope, m, hands);
  const { rows: held } = await orgQuery<{ total: string }>(
    c,
    scope,
    `select coalesce(sum(amount), 0) as total from points_ledger
     where org_id = $1 and member_id = any($2::uuid[]) and source = 'xidach_hold' and ref = any($3::text[])`,
    [memberIds, rows.map((r) => r.ref)],
  );
  const paid = rows.reduce((sum, r) => sum + r.amount, 0);
  if (Number(held[0]!.total) + paid !== 0 || rows.some((r) => r.amount < 0))
    throw new XidachFault("holds_mismatch", "xidach: holds and returns do not match");
  for (const r of rows) {
    if (r.amount === 0) continue;
    const row = await insertLedgerRow(c, scope, {
      memberId: r.memberId,
      amount: r.amount,
      source: "xidach_return",
      ref: r.ref,
      reason: null,
      actor: "system",
    });
    if (!row.inserted) throw new XidachFault("ledger_conflict", "xidach: ledger insert conflict");
  }
}

const date = (ms: number | null) => (ms === null ? null : new Date(ms));

/**
 * Writes what changed between the loaded table and `after`: hands, then the returns, then the round row, then the
 * signal. Hand results and ledger rows are written before the round is `finished`.
 */
export async function saveTable(
  c: TxClient,
  scope: OrgScope,
  m: RoundRow,
  loaded: Loaded,
  after: Table,
): Promise<void> {
  const before = loaded.table;
  if (after === before) return;
  check(after, m.bet_total);
  for (const [i, h] of after.hands.entries()) {
    const old = before.hands[i]!;
    if (h.cards.length === old.cards.length && h.ended === old.ended && h.result === old.result)
      continue;
    const done = await orgQuery(
      c,
      scope,
      `update xidach_hands set cards = $3::text[], ended = $4, result = $5, amount = $6
       where org_id = $1 and id = $2 and result is null returning id`,
      [loaded.hands.get(h.seat)!.id, h.cards, h.ended, h.result, h.amount],
    );
    if (done.rows.length === 0)
      throw new XidachFault("hand_write", "xidach: hand cannot be written");
  }
  if (after.status === "finished") await pay(c, scope, m, after, loaded.hands);
  const params: unknown[] = [
    m.id,
    before.status,
    after.status,
    date(after.deadlineAt),
    date(after.dealtAt),
    date(after.endedAt),
    after.bankerCards,
  ];
  // The deck is written at the deal only.
  const deck = before.status === "betting" ? ", deck = $9::text[]" : "";
  if (deck) params.push(after.deck);
  const done = await orgQuery(
    c,
    scope,
    `update xidach_rounds set status = $4, deadline_at = $5, dealt_at = $6, ended_at = $7,
       banker_cards = $8::text[]${deck}
     where org_id = $1 and id = $2 and status = $3 returning id`,
    params,
  );
  if (done.rows.length === 0)
    throw new XidachFault("round_write", "xidach: round cannot be written");
  if (publicChange(before, after)) await notifyRoom(c, scope, m.room_id, "xidach");
}

/** `advance` with the real shuffle: the phases that are over at `now`, not yet saved. */
export const overdue = (table: Table, now: Date): Table =>
  advance(table, now.getTime(), shuffledDeck);

/** Loads, resolves what is overdue and saves, in the caller's transaction. The caller holds the round lock. */
export async function resolveTable(
  c: TxClient,
  scope: OrgScope,
  m: RoundRow,
  now: Date,
): Promise<void> {
  const loaded = await loadTable(c, scope, m);
  await saveTable(c, scope, m, loaded, overdue(loaded.table, now));
}
