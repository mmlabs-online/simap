Status: READY

# Plan — SIM-258: Cookie gifts: schema, service, API and boards (PTS-16)

## Scope summary
`docs/spec-v1.md` §6 **PTS-16 Gift cookies to another member** (lines 3433–3470), quoted parts this ticket implements:
- "Any active member (every tier) gives cookies to another active member of the same org. Giving to oneself: 422
  `self_gift` (and a DB check). A recipient who is deactivated, left, has a pending removal, is a pending invitation or
  belongs to another org: 422 `not_found` (R6). While points are off the action is hidden and the API answers 409
  `points_off` (PTS-02)."
- "A whole positive number. The only limit is the sender's balance ... more than the current spend balance is 422
  `not_enough_points`, nothing written. Two gifts sent at the same time can never take the balance below 0 (the balance
  check and the write run under one per-member lock in one transaction, SYS-02)."
- "Message. Optional, 0–200 code points after NFC and trimming; empty is stored as no message."
- "One CookieGift row (§4), one `gift_sent` ledger row for the sender (−amount) and one `gift_received` row for the
  recipient (+amount), both with ref = the browser request id (UUID, D168), one audit row (SYS-03) and one NTF-01
  notification to the recipient ("<sender> gave you N cookies" with the message), all in one transaction. A re-send or
  double click writes nothing new and returns the first result. Every query is org-scoped (R6); domain refusals are
  409/422, never 401/403 (R7)."
- "`gift_received` counts as earned for the recipient (PTS-01) and in **Top Hoa Hậu**; `gift_sent` is a spend: not
  earned, and it counts in **Kẻ hủy diệt cookie** (PTS-08). Balances, and so **Top đại gia**, change on both sides."
- "The sender's and the recipient's history show the gift with the other member's name and the message ... Admins see
  gifts in a member's history like kudos (OQ-145)."
- Out of scope: "taking a gift back by the sender (an Admin reversal, PTS-09, stays the only correction), Admin limits
  or a switch for gifts."

§4 **CookieGift** (line 177): "org, from member, to member, amount (whole number > 0), message (optional, 1–200 code
points, NFC), request id, created at | from ≠ to (DB check); unique (org, request id). Writes one `gift_sent` ledger row
for the sender and one `gift_received` row for the recipient in the same transaction; the sender's balance is checked
under a per-member lock."

PTS constraints (lines 2906–2918, amended): "The one transfer between members is a cookie gift (PTS-16, D233)";
"earned = sum of every row except spends and their refunds (`purchase`, the PTS-12 music rows ... and `gift_sent`,
PTS-16) and the SiLoteri rows"; "every paying event is idempotent through unique (org, member, source, ref)".

PTS-08 (lines 3068–3075): Top Hoa Hậu "... Cookie gifts received (`gift_received`, PTS-16, D233) count too"; Kẻ hủy diệt
cookie "(spends: `purchase`, music upload, queue and skip, SiLoteri tickets, cookie gifts sent `gift_sent`, PTS-16,
D233)".

`work/decisions.md` **D233**: "Only limit: the sender's balance (no Admin switch, no weekly cap). Optional message
(0–200 code points), recipient notified (NTF-01), both histories name the other member. `gift_received` counts as
earned and in Top Hoa Hậu; `gift_sent` is a spend and counts in Kẻ hủy diệt cookie (PTS-08). New §4 CookieGift and
ledger sources `gift_sent` / `gift_received` (expand migration, R2)." Also D168 (request id = ref), D161 / R6, R7, R2.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `POST /api/points/gifts` moves N cookies: sender −N, recipient +N; one `cookie_gifts` row, one `gift_sent`, one `gift_received` ledger row, one audit row, one notification to the recipient, one transaction | `src/server/points/gifts.db.test.ts` › "writes one gift, two ledger rows (ref = gift id), one points.gift audit row and one gift_received notification; 201" and › "a failure after the gift insert rolls back every row"; route contract in `src/app/api/points/gifts/gifts-route.test.ts` |
| 2 | Refusals: 409 `points_off`; 422 `self_gift`; 422 `not_found` (unknown, deactivated, left, removal pending, invitation id, other-org member); 422 `not_enough_points`; 422 validation (non-positive / non-integer amount, message > 200 code points NFC); no 401/403 after a side effect | `gifts.db.test.ts` › refusal block (each case asserts the status/code **and** zero new rows in `cookie_gifts`, `points_ledger`, `audit_log`, `notifications`); `src/lib/validate/gifts.test.ts`; `gifts-route.test.ts` (400/422 mapping; service never called on 400/422/503); R7 by reading: the route returns 401/403 only from `withAuth` |
| 3 | Re-send with the same request id writes nothing new and returns the first result; two concurrent gifts never take the sender below 0 | `gifts.db.test.ts` › "replay by the same sender: 200, same gift, no new rows (even after the balance is spent and the recipient left)", › "replay of another sender's id: 409 not_allowed, nothing written", › "two parallel gifts of 7 from a balance of 10: one 201, one 422 not_enough_points, balance 3", › "A->B and B->A in parallel both commit (no deadlock)" |
| 4 | `gift_received` is earned and counts in Top Hoa Hậu; `gift_sent` is not earned and counts in Kẻ hủy diệt cookie | `ranking.db.test.ts` › earners "gift_received rows count; gift_sent does not", spenders "gift_sent counts as a spend", richest "a gift changes both balances"; `gifts.db.test.ts` › "earned: recipient +N, sender unchanged"; `src/lib/points/sources.test.ts` partition tests |
| 5 | Both histories show the gift with the other member's name and the message; every query org-scoped (R6) | `history.db.test.ts` › "gift rows carry the other member (recipient on gift_sent, giver on gift_received) and the message as reason; own and Admin views; other rows have no gift key; a check-in row (date ref) next to a gift does not break the uuid cast"; `gifts.db.test.ts` › "a recipient id from another org is 422 not_found"; review: every new SQL uses `orgQuery` with `org_id = $1` |
| 6 | Unit tests (validator, refusal order) and DB tests (transaction, idempotency, concurrent balance, board sums) pass; the migration is forward-only and the previous image keeps working | `pnpm test`, `pnpm test:db` (CI), `pnpm schema:check` on local compose DB (new section 49), `src/lib/notifications/notifications.test.ts` kind-list parity, migration header states previous-image behaviour; reviewer reads that the migration only adds (table, functions, triggers, wider checks) |

## Ming verification after merge
- Manual run on a real org after deploy (needs two signed-in members; UI lands in SIM-259, so via the API or after
  SIM-259): gift, then check both balances, both histories, the recipient's notification and the Top Hoa Hậu / Kẻ hủy
  diệt cookie boards.
- Pre-release: take the DB backup before `pnpm migrate` on production (Ming's release step; the migration widens
  `points_ledger` checks under ACCESS EXCLUSIVE, `lock_timeout 5s`).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261221100000_cookie_gifts.sql` | New: `cookie_gifts` table + append-only guard, wider `notifications_kind_check`, wider ledger source/sign checks, redefined `points_ledger_before_insert()` | §4 CookieGift, ledger sources (R2) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | One entry for the migration (same style as the SIM-214 entry at line 404) | Project convention for every migration | No |
| `scripts/schema-check.mjs` | New section `49` (next free number after `48`): gift table constraints, guard, ledger signs, reversal rule, notification kind | Prepare: migration tickets run `pnpm schema:check` | No |
| `src/lib/points/sources.ts` | Add `gift_sent`, `gift_received` to `POINTS_SOURCES` (end, same order as the check); `gift_sent` to `SPEND_SOURCES` | One source list mirrors the DB checks; spend → not earned, negative, spenders board | No |
| `src/lib/points/sources.test.ts` | Update partition / spend / reversible expectations | Tests pin the lists | No |
| `src/lib/validate/points.ts` | Add `GiftInput`, `validateGiftBody`, `giftMessage` (lines ~189–203 neighbourhood, after `validateKudosBody`) | Boundary validation (lib/validate, R1) | No |
| `src/lib/validate/gifts.test.ts` | New unit tests for `validateGiftBody` / `giftMessage` | R5 | No |
| `src/lib/points/gifts.ts` | New pure module: `GIFT_AMOUNT_MAX`, `giftRefusal()` (refusal order), DTO types `GiftItem`, `GiftSendResponse` | Pure logic first; DTO shared with SIM-259 | No |
| `src/lib/points/gifts.test.ts` | New unit tests for `giftRefusal` order | R5 | No |
| `src/server/points/gifts.ts` | New service `sendGift()` | The write path | No |
| `src/server/points/gifts.db.test.ts` | New DB integration tests | R5 | No |
| `src/app/api/points/gifts/route.ts` | New `POST` handler | API | No |
| `src/app/api/points/gifts/gifts-route.test.ts` | New route tests (service mocked, as `src/app/api/kudos/kudos-routes.test.ts`) | R5 | No |
| `src/server/points/ranking.ts` | `EARNERS_SQL` (lines 35–48): count `gift_received` and reversals of `gift_received`; update comment | PTS-08 Top Hoa Hậu | No |
| `src/server/points/ranking.db.test.ts` | Gift cases on the three boards; add `gift_sent` to the "only kudos rows count" noise (line 252) and rename the test | R5 | No |
| `src/server/points/history.ts` | `HISTORY_GIFT_COLUMNS` / `HISTORY_GIFT_JOIN`, used in `memberPage` (lines 89–108) | History names the other member | No |
| `src/lib/points/history.ts` | `PointsHistoryRow.gift_member_id/gift_member_name`, optional `PointsHistoryItem.gift`, `toHistoryItem` maps it only on gift rows | DTO | No |
| `src/lib/points/history.test.ts` | `toHistoryItem` gift mapping | R5 | No |
| `src/server/points/history.db.test.ts` | Gift history case | R5 | No |
| `src/lib/notifications/types.ts` | Add `gift_received` to `NOTIFICATION_KINDS` (line 20 area) and to the payload doc comments | New NTF-01 kind | No |
| `src/lib/notifications/build.ts` | Add `giftReceived(memberId, ledgerId, {amount, sender, message})` next to `kudosReceived` (line 174) | Notification event | No |
| `src/lib/notifications/notifications.test.ts` | `giftReceived` payload test (sender cap 80, excerpt via `excerpt()`, no excerpt without message) | R5 | No |
| `src/ui/copy/notifications.ts` | `gift_received` text (required by `satisfies Record<NotificationKind, …>`, line 101) | Typecheck; spec text "<sender> gave you N cookies" | No |
| `src/ui/notifications/notifications-state.ts` | Add `case "gift_received":` to the points group (line 45–51) | Every kind has a link (test at `notifications-state.test.ts:103`) | No |
| `src/ui/copy/cookie-copy.test.ts` | `gift_received` text cases (singular/plural, with/without message, no sender) | R5 | No |
| `src/ui/copy/points.ts` | `sources.gift_sent` / `sources.gift_received` labels (required by `satisfies Record<PointsSource, string>`, line 163) | Typecheck + `history-format.test.ts:58` | No |
| `src/lib/api/error.ts` | Add `self_gift`, `invalid_gift_message` to `API_ERROR_CODES` (near `self_kudos`, line 153) | New domain codes | No |
| `src/ui/copy/api.ts` | Copy for the two codes (required by `satisfies Record<ApiErrorCode, string>`, line 203) | Typecheck | No |

Not modified (ticket listed): `src/server/points/ledger.ts` (`insertLedgerRow` already covers both rows), `src/server/points/balance.ts`
(its SQL lists derive from `sources.ts`). Not touched: `src/lib/points/celebration.ts`, `src/ui/points/history-format.ts`,
`src/ui/kudos/**`, history rendering and the dialog — all SIM-259.

## Data model / migration
File `db/migrations/20261221100000_cookie_gifts.sql`, expand-only, `set local lock_timeout = '5s';`. Header comment in
the style of `20261216110000_lottery_schema.sql` lines 1–27: tickets/decisions (SIM-258, PTS-16, D233, D168), previous
image behaviour, later-widening rule, rollback note (below).

1. **Table `cookie_gifts`** (modelled on `kudos`, `20261211090000_kudos.sql` lines 17–33). `id` **is** the browser
   request id (D168, as kudos), so the primary key `(org_id, id)` is the spec's "unique (org, request id)"; no separate
   `request_id` column.
   | Column | Type | Null | Default |
   |---|---|---|---|
   | `id` | uuid | not null | — (request id) |
   | `org_id` | uuid | not null | — |
   | `from_member_id` | uuid | not null | — |
   | `to_member_id` | uuid | not null | — |
   | `amount` | integer | not null | — |
   | `message` | text | null | — |
   | `created_at` | timestamptz | not null | `now()` |
   Constraints: `cookie_gifts_pkey primary key (org_id, id)`; `cookie_gifts_from_member_fkey foreign key (org_id,
   from_member_id) references members (org_id, id)`; `cookie_gifts_to_member_fkey` likewise; `cookie_gifts_not_self_check
   check (from_member_id <> to_member_id)`; `cookie_gifts_amount_check check (amount > 0)`;
   `cookie_gifts_message_check check (message is null or (btrim(message) = message and char_length(message) between 1
   and 200))`. No extra index: no reader in this ticket queries by member (history joins on the primary key).
2. **Append-only guard**: function `cookie_gifts_append_only()` raising `55000` / constraint `cookie_gifts_append_only`;
   triggers `cookie_gifts_no_change_trg` (before update or delete, per row) and `cookie_gifts_no_truncate_trg` (before
   truncate, per statement) — same shape as `kudos_append_only` (kudos migration lines 43–50).
3. **Notification kind**: drop and re-add `notifications_kind_check` with the 19 kinds of
   `20261216110000_lottery_schema.sql` lines 189–198 plus `'gift_received'`, written in the same `check (kind in (...))`
   form (parsed by `notifications.test.ts:367`). `notifications_entity_type_check` unchanged (entity type `points`).
4. **Ledger, last** (ACCESS EXCLUSIVE + scan): drop/re-add `points_ledger_source_check` with the 15 sources of lines
   315–317 plus `'gift_sent', 'gift_received'` at the end (order = `POINTS_SOURCES`); drop/re-add
   `points_ledger_sign_check` with `'gift_sent'` added to both negative lists (lines 320–323 form, parsed by
   `sources.test.ts:40`); `create or replace function points_ledger_before_insert()` copied exactly from lines 326–346,
   only the refused list `r.source in (...)` gains `'gift_sent'` (keeps the `r.source in (` form parsed by
   `sources.test.ts:47`). `gift_received` stays reversible (spec PTS-16 out of scope: "an Admin reversal ... stays the
   only correction"; PTS-03).
5. **Previous image** (header): never reads `cookie_gifts`, never writes `gift_sent`, `gift_received` or the new kind,
   so every check accepts all it writes. Rolling the app back **after gifts exist**: its `NOT_EARNED_SOURCES` lacks
   `gift_sent`, so the sender's earned figure would include the negative row; its boards would ignore gift rows; its
   history labels them "Other" (`sourceLabel` fallback). Rolling back this release alone is clean.
6. **Later-widening rule** (header): any later ledger source/sign widening keeps the two gift sources; any later
   `notifications_kind_check` widening keeps `kudos_received`, `lottery_result` and `gift_received`.
7. **Rollback** (forward-only, R2): a later migration drops the triggers, function and table (backup first), narrows
   the kind check only after deleting `gift_received` notifications, and the ledger checks stay wide while gift rows
   exist (append-only ledger).

`scripts/schema-check.mjs` section `49` (pattern of section 45, lines 6841–6929): columns/types; self-gift refused
`cookie_gifts_not_self_check`; amount 0 refused; message `' x'`, `''` and 201 chars refused, `null` accepted;
duplicate `(org, id)` refused `cookie_gifts_pkey`; a member id of another org refused (FK); update/delete refused
`cookie_gifts_append_only`; ledger `gift_sent` −5 accepted / +5 refused `points_ledger_sign_check`; `gift_received` +5
accepted / −5 refused; reversal of a `gift_sent` row refused (`points_ledger_reversal_rule` or sign check); reversal of
a `gift_received` row accepted; `gift_received` notification with entity type `points` accepted, every previous kind
still accepted, unknown refused.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/points/gifts` | JSON `{ memberId: uuid, amount: integer, requestId: uuid, message?: string \| null }` — strict keys (`message` optional) | 201 first write / 200 replay: `{ gift: { id, to: { id, displayName }, amount, message: string \| null, createdAt }, spend }` (`spend` = the sender's current spend balance, as `unlock` returns), header `Cache-Control: no-store` | 400 `invalid_request` (not JSON, wrong keys, non-canonical uuid, `amount` not a number, `message` not string/null); 422 `invalid_points` (amount not a safe integer, ≤ 0 or > 2147483647); 422 `invalid_gift_message` (after NFC + trim: > 200 code points or a control/format character); 503 `unavailable`; 409 `points_off`; 422 `no_linked_member`; 409 `not_allowed` (request id used by another sender); 422 `member_not_assignable` (sender leaving / removal pending); 422 `self_gift`; 422 `not_found`; 422 `not_enough_points`; 401/403 only from `withAuth` | `withAuth(…, { tier: "user" })` — any member of the token's org |

Error body is the standard `{ error: { code } }` (`apiError`), no extra fields.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/gifts.test.ts` › accepts `{memberId, amount, requestId}` and with `message`; returns `message: null` when absent, null, `""` or whitespace | AC2, spec "empty is stored as no message" |
| › message is NFC-normalised and trimmed; 200 code points of Vietnamese (`"ệ".repeat(200)` decomposed input) accepted; 201 refused `message`; `.length` not used (emoji 200 accepted) | AC2, Domain focus (diacritics) |
| › control characters (`\n`, `\u200b`) refused `message` | AC2 |
| › amount 0, −1, 1.5, 2147483648, NaN refused `amount`; 1 and 2147483647 accepted; `"5"` is `body` | AC2 |
| › extra key, missing key, non-canonical uuid, non-object, array → `body` | AC2 |
| `src/lib/points/gifts.test.ts` › `giftRefusal` order: self before not_found before not_enough_points; recipient inactive → not_found; amount = spend accepted; spend ≤ 0 refuses any amount | AC2 refusal order |
| `src/lib/points/sources.test.ts` › updated: `gift_sent` in SPEND/NEGATIVE/NOT_EARNED/NOT_REVERSIBLE; `gift_received` in EARNING, reversible; lists equal the new migration's checks | AC4, list drift |
| `src/lib/points/history.test.ts` › `toHistoryItem` adds `gift: { member }` only when `gift_member_id` is set | AC5 |
| `src/lib/notifications/notifications.test.ts` › `giftReceived` payload `{amount, sender, excerpt}`; sender capped to 80 code points; excerpt = `excerpt(message)` (80); no `excerpt` key without message; kind-list parity test passes | AC1 |
| `src/ui/copy/cookie-copy.test.ts` › `gift_received`: "Lan gave you 20 cookies: \"Thanks\"", "Lan gave you 1 cookie.", "Someone gave you 5 cookies." | AC1 text |
| `src/app/api/points/gifts/gifts-route.test.ts` › 201/200 pass-through with `no-store`; 400 cases; 422 `invalid_points` / `invalid_gift_message`; 503 without pool; service errors mapped to status+code; service not called on 400/422/503; service receives `{sub, access}` from the token, never from the body | AC1, AC2, R7 |
| `src/server/points/gifts.db.test.ts` › writes one gift, two ledger rows (ref = gift id, actor = sender sub, reason = message), one `points.gift` audit row (meta `{toMemberId, amount}`, no message) and one `gift_received` notification; 201; balances −N / +N | AC1 |
| › without a message: `message` null, both ledger `reason` null, no `excerpt` | AC1 |
| › a failure after the gift insert rolls back every row (force with a recipient notification insert failure, e.g. a stubbed `writeNotifications` throwing, or a deferred check) | AC1 one transaction |
| › points off: 409, nothing written | AC2 |
| › super-admin (no member row): 422 `no_linked_member` | AC2 |
| › sender with `removal_requested_at` / `left_org_at`: 422 `member_not_assignable` | AC2 |
| › self: 422 `self_gift`; recipient unknown id, deactivated, left, removal pending, an `invitations.id`, a member of another org: 422 `not_found`; each writes nothing | AC2, R6 |
| › amount = balance accepted (balance 0 after); balance + 1: 422 `not_enough_points`; negative balance (after a reversal): refused | AC2 |
| › replay by the same sender: 200, same gift body, no new rows, even after the balance is spent and the recipient left | AC3 |
| › replay of another sender's id: 409 `not_allowed`, nothing written | AC3 |
| › two parallel gifts of 7 from a balance of 10 (two pool clients, `Promise.all`; optionally `waitForLockWait`): exactly one 201 and one 422 `not_enough_points`; final balance 3 | AC3 |
| › A→B and B→A in parallel both commit (no deadlock); a recipient's own unlock in parallel with an incoming gift both commit | AC3, lock order |
| › earned: recipient `earnedAllTime`/`earnedThisMonth` +N; sender earned unchanged (`readMemberBalance`) | AC4 |
| `src/server/points/ranking.db.test.ts` › earners: `gift_received` rows count with kudos; `gift_sent` does not; a reversal of a `gift_received` row subtracts in the week of the reversed row | AC4 |
| › spenders: `gift_sent` counts as a spend | AC4 |
| › richest: after a gift both balances change on the board | AC4 |
| › existing EXPLAIN test "earners: the l ledger scan uses points_ledger_org_month_member_idx" still passes with the new predicate | AC4 perf |
| `src/server/points/history.db.test.ts` › gift rows carry the other member (recipient on `gift_sent`, giver on `gift_received`) and the message as `reason`, in own and Admin (`listMemberHistory`) views; non-gift rows have no `gift` key; a check-in row (date `ref`) in the same page does not break the `uuid` cast | AC5 |
| Existing `points.db.test.ts:232` (every `POINTS_SOURCES` entry) and `history-format.test.ts:58` pass with the new sources | list drift |

## Approach
1. **Migration** as above; then `sources.ts` + `sources.test.ts` (the parity tests read the new migration).
2. **Validator** `validateGiftBody(body): { ok: true; value: GiftInput } | { ok: false; field: "body" | "amount" | "message" }`
   in `src/lib/validate/points.ts`. Keys: `["memberId","amount","requestId"]` plus `"message"` when present (the
   `validateUnlockBody` pattern, line 213). `giftMessage(v)`: `undefined`/`null` → null; non-string → body; NFC, trim;
   empty → null; > 200 code points (`[...s].length`) or `CONTROL` (line 26) → invalid. Amount: `typeof number`
   else body; `Number.isSafeInteger && 1 ≤ n ≤ GIFT_AMOUNT_MAX (2147483647)` else amount.
3. **Pure** `src/lib/points/gifts.ts`: `giftRefusal({ senderId, recipientId, recipient: { active } | null, amount,
   spend }): "self_gift" | "not_found" | "not_enough_points" | null` in that order; DTO types.
4. **Service** `sendGift(pool, scope, ctx: {sub, access}, input, now?)` in `src/server/points/gifts.ts`, one `withTx`,
   in this order (all checks before the first write, R7):
   1. Member caller: `select id, display_name, status, left_org_at, removal_requested_at from members where org_id = $1
      and sub = $2 for no key update` — the **same row lock** as `unlock.ts:63` and `lockMemberForCharge`
      (`music-charge.ts:37`, used by `lottery/buy.ts:147`), so gifts serialise with every other spend of the sender.
      Super-admin: no lookup.
   2. `readPointsSettings` → off: `POINTS_OFF` (409).
   3. No member row → 422 `no_linked_member` (kudos/unlock precedent).
   4. Replay: `select` from `cookie_gifts` joined to the recipient where `org_id = $1 and id = requestId`; other
      sender → 409 `not_allowed`; same sender → 200 with the first gift and the current `spend`. Runs before the
      remaining checks so a replay succeeds after the balance dropped or the recipient left (kudos precedent).
   5. Sender not active (status, `left_org_at`, `removal_requested_at`) → 422 `member_not_assignable` (kudos/unlock).
   6. Recipient: `self_gift` is decided from `input.memberId === sender.id` before any lookup; otherwise `select …
      from members where org_id = $1 and id = $2 for key share` (compatible with `no key update`, so A→B and B→A
      cannot deadlock; the recipient's own spends are not blocked). `readMemberBalance(c, scope, sender.id).spend`.
      `giftRefusal(...)` → 422 code.
   7. Writes: insert `cookie_gifts` `on conflict (org_id, id) do nothing returning created_at` (0 rows → re-run the
      replay, then throw, as kudos lines 268–273); `insertLedgerRow` `gift_sent` (−amount) for the sender and
      `gift_received` (+amount) for the recipient, both `ref = requestId`, `reason = message`, `actor = ctx.sub`
      (`!inserted` → throw); `writeAudit({ action: "points.gift", entity: "cookie_gifts", entityId: requestId, meta: {
      toMemberId, amount } })` (grants precedent, `grants.ts:180`; no message in meta, R3); `writeNotifications` with
      `giftReceived(to.id, receivedRow.id, { amount, sender: sender.display_name, message })`. Return 201 with the
      new `spend`. Never log the message.
5. **Route** `src/app/api/points/gifts/route.ts`, the kudos route shape (`src/app/api/kudos/route.ts`): `withAuth`,
   `readJson` → 400, validator → 400/422, `getPool` → 503, `sendGift`, `Response.json(value, { status, headers:
   NO_STORE })`, errors via `apiError(status, code)`.
6. **Boards** `EARNERS_SQL`: `(l.source in ('kudos', 'gift_received') or (l.source = 'reversal' and o.source in
   ('kudos', 'gift_received')))`; comment updated. Spenders and richest need no SQL change (`SPEND_SQL` derives from
   `SPEND_SOURCES`). Run the EXPLAIN test to confirm the partial index (`where source <> 'purchase'`) is still chosen.
7. **History**: in `history.ts` add
   `HISTORY_GIFT_COLUMNS = ", gm.id as gift_member_id, gm.display_name as gift_member_name"` and
   `HISTORY_GIFT_JOIN = left join cookie_gifts g on g.org_id = l.org_id and g.id = case when l.source in
   ('gift_sent','gift_received') then l.ref::uuid end and l.member_id = case when l.source = 'gift_sent' then
   g.from_member_id else g.to_member_id end left join members gm on gm.org_id = l.org_id and gm.id = case when l.source
   = 'gift_sent' then g.to_member_id else g.from_member_id end` — the `uuid` cast sits inside a CASE guarded by source,
   like the lottery join (line 52). Used in `memberPage` for both own and Admin views. `toHistoryItem` sets
   `gift: { member: { id, displayName } }` only when `gift_member_id` is non-null. The message travels as the ledger
   `reason` (visible to the old image too).
8. **Notifications/copy**: kind, builder, copy (`${p.sender || "Someone"} gave you ${cookies(p.amount)}` +
   `: "${p.excerpt}"` or `.`), href case, source labels ("Cookies given", "Cookies received"), API error copy
   (`self_gift`: "You cannot give cookies to yourself.", `invalid_gift_message`: "A message can be up to 200
   characters on one line.").
9. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; locally
   `pnpm migrate`, `pnpm schema:check`, `pnpm test:db`.

Rules: **R1** validator and pure logic in `src/lib/**`, service in `src/server/**` with `import "server-only"`, only the
route imports server code. **R2** one expand-only forward migration; nothing applied is edited. **R6** every query via
`orgQuery` with `org_id = $1` from the verified token; the recipient is looked up only in the scope org; sender from
the token `sub`, never from the body; no cross-org read. **R7** 401/403 only from `withAuth`; domain refusals 409/422;
all refusals precede the first write. **R3** message never logged, not in audit meta. **R5** tests above.

## Specialist input used
- database-optimizer:
  - Adopted: `lock_timeout`; table shape, FKs, self/amount/message checks; append-only guard; ledger checks widened
    last; trigger copied with one list change; kind check re-read (latest is `20261216110000`, 19 kinds — confirmed no
    later widening); `gift_sent` in `SPEND_SOURCES`; earners `gift_received`; sender `for no key update` first and
    recipient `for key share` (no deadlock); replay before balance/recipient checks; concurrency DB test; uuid cast
    guarded in the join; header rollback note.
  - Rejected: `gift_received` in `NOT_REVERSIBLE_SOURCES` — spec PTS-16 says an Admin reversal "stays the only
    correction", and PTS-03 lets an Admin reverse any whole earned row; it stays reversible like `kudos`.
  - Rejected: ledger-id FK columns + insert match trigger on `cookie_gifts` — the kudos precedent links by `ref` only,
    the single writer inserts all rows in one transaction, and the DB tests pin the rows; keeps the ticket smaller.
  - Rejected: per-member indexes — no reader in this ticket.
  - Open questions resolved: Q1 request id = gift id (kudos/D168); Q2 Top Hoa Hậu = earners, Kẻ hủy diệt cookie =
    spenders (PTS-08 lines 3068–3074); Q3 new kind `gift_received`; Q4 Admins give and receive (spec "every tier"),
    boards already hide them (D187); Q5 `no_linked_member` 422 (kudos/unlock); Q6 `writeAudit` `points.gift`
    (grants precedent).
- api-platform-engineer:
  - Adopted: path `/api/points/gifts`, camelCase strict body, optional `message`; request id = gift id = ledger ref
    (the ledger key is `(org_id, member_id, source, ref)`, `ledger.ts:102`, so the two rows never collide); 201/200
    replay/409 other sender; `no-store`; `self_gift` decided before the recipient lookup; new kind with sender +
    excerpt, entity = the recipient's ledger row; `invalid_points` reused (grants); `member_not_assignable` for an
    inactive sender.
  - Changed: response balance key named `spend` (matches `unlock` and `PointsBalanceDto`); message excerpt capped with
    the existing `excerpt()` (80 code points) because `notifications_payload_check` limits the payload to 1024 bytes
    (`20261203150000_notifications.sql:25`) and 200 four-byte code points plus an 80-char sender could exceed it;
    `invalid_gift_message` instead of `invalid_message` (that code's copy says "1 to 500 characters", chat).
  - Rejected: `{balance}` on `not_enough_points` and a per-gift maximum other than int range — not in the spec (D233:
    only the balance limits).

## Assumptions
- A reversal of a `gift_received` row (Admin correction) subtracts from Top Hoa Hậu in the week of the reversed row,
  exactly like a reversal of `kudos` (PTS-08 rule extended to the new earned-from-members source). It does not refund
  the sender (a reversal touches one row, PTS-03).
- A replay by the same sender with a different body (amount/recipient) returns the first gift, as kudos does (spec:
  "returns the first result").
- Minimal UI copy (source labels, notification text, two API error texts) and one `notifications-state.ts` case are
  added here only because `satisfies Record<…>` typing and existing tests require them; the dialog, history rendering
  ("Gift from An"), celebration (`CELEBRATED_SOURCES`) and gift-specific `not_enough_points` wording stay in SIM-259.
  No screen changes visibly except the new source labels; the PR says so instead of screenshots.
- Gift cycles (A→B→A) inflate earned and Top Hoa Hậu; accepted by Ming's "Tính cả" (D233); noted in the PR.
- Hotspots: `scripts/schema-check.mjs` and `db/migrations/README.md` are also edited by GAME-051 (board state `DONE`, so
  possibly not merged yet) — expect a rebase; if GAME-051 adds a section `49`, use the next free number. No open ticket edits the
  points files.
- The migration timestamp `20261221100000` sorts after every existing migration (latest `20261218120000`); if a newer
  one lands first, rename before merge.

## Blocking questions
None

## Split proposal
None. Estimate ≈ 450 changed production lines (migration ~110, service ~180, the rest small list/SQL/copy edits) plus
≈ 650 test lines. It stays one cycle because the parts are interlocked (the sources lists, migration checks and parity
tests must change together, and the service is the only writer of the new sources). If the orchestrator prefers a split:
slice A = migration + sources + boards + schema-check; slice B = validator, service, route, history, notification.
