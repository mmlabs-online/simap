# Security review: SIM-238

## Attempt 1

**Verdict: no blockers (no 🔴) and nothing that should be fixed (no 🟡); notes only.** I had read-only tools: I couldn't run `git diff` or the checks, so I reviewed the files as they are in the working tree. The `history.db.test.ts` result has to come from the implementer or CI (R5).

### Findings
- 🟢 **The new subquery is scoped correctly (R6)** (`src/server/points/history.ts:50-57`).
  - The lateral subquery filters on `t.org_id = l.org_id`, `t.draw_id = d.id` and `t.member_id = l.member_id`, and `d` is joined on `d.org_id = l.org_id`.
  - The outer query fixes `l.org_id = $1` (the scope org) and `l.member_id = $2`. On the member's own path, `$2` comes from `myMemberId`, which is taken from the verified token (l.153-155).
  - `count(*)` without `group by` returns exactly one row, so the lateral join cannot duplicate rows or shift pagination.
  - Rows that are not prizes get 0 counts and null columns.
  - The counts are worked out the same way as in `state.ts:215-216`.
  - The output is only two aggregate numbers over the member's own tickets.
- 🟢 **Admin views are unchanged.**
  - The lottery columns and join are added only when `own === true`, which only `listOwnHistory` sets.
  - `listMemberHistory`, `listGrantedBy` and `readHistoryEntry` don't use them.
  - `toHistoryItem` returns `lottery: null` when there is no draw, and adds the parts only for `lottery_prize` rows.
  - Tests cover this at `history.db.test.ts:253, 304-305`.
- 🟢 **The DB test would catch a leak across members or orgs** (`history.db.test.ts:256-306`).
  - Member B's tickets aren't counted for member A.
  - Another org's ticket that would win the jackpot would change A's `jackpotShare`, so the `amount - 200` assertion would fail.
- 🟢 **No overflow risk.** At l.48, won × prize_per_ticket is at most the jackpot, which is capped at 99,999,999, so the `::int` cast is safe.
- 🟢 **2-digit winners are never named (OQ-300).**
  - The server's `winners` list only includes `status = 'won'` (`state.ts:164`).
  - The bubble and the panel show the 2-digit result as a count only (`lottery.ts:52-56`, `LotteryParts.tsx:112-119`).
- 🟢 **D213 holds.** No draw hash or salt is rendered.
- 🟢 **The notification whitelist is tight** (`build.ts:320-333`). It accepts only positive safe integers.
- 🟢 **Both dev pages return notFound outside development.**
  - `/dev/siloteri` and `/dev/kiosk` check `NODE_ENV` and load the demo with a dynamic import only in development.
  - `siloteri/page.test.tsx` covers production and test.
  - Query parameters are narrowed, and the pages don't import `@/server`.
- 🟢 **No unsafe rendering.** The only `dangerouslySetInnerHTML` is in `layout.tsx` and was already there; this PR doesn't touch it.
- 🟢 **R3 and R7 are untouched.**

### Follow-ups
- Performance: the subquery filters on `(org_id, draw_id, member_id)`, but the index is on `(org_id, draw_id, number)`. Fine at 51 rows or fewer; add an index if draws grow large.
- The `l.ref::uuid` cast was already there before this PR. If a `lottery_prize` row ever has a `ref` that isn't a UUID, the member's own history page fails. Guard the cast later.
- Long jackpot winner names can push the 2-digit count out of the 60-character kiosk bubble. This is not a leak.

## Attempt 2

**Verdict: no 🔴 and no 🟡; notes only.** I had only read-only tools, so I reviewed the working tree after merge d9336bce. I ran no diff, checks or tests.

### Findings
- 🟢 **The dev page still returns notFound outside development** (`src/app/dev/siloteri/page.tsx:21-43`).
  - All three demos load through a dynamic `import()`, and only when `NODE_ENV === "development"`.
  - Query parameters are narrowed before use.
  - `page.test.tsx:22-38` covers production, test and development. It stubs only `./SiLoteriDemo`; see Follow-ups.
- 🟢 **No `@/server` imports** in `src/app/dev/siloteri/*`.
- 🟢 **`SettledTicketBalls` shows only the caller's own tickets** (`LotteryPanelParts.tsx:108-145`): their digits and text badges. It renders no names, hash, salt or commitment.
- 🟢 **`matchedDigitMask` is pure display logic** (`match.ts:54-67`). It works from the number already drawn and does no I/O.
- 🟢 **2-digit winners are still not named (OQ-300).**
  - Only `LotteryParts.tsx:112-114` renders names, and those come from `r.winners`, which holds jackpot winners only.
  - The 2-digit result is shown as a count.
  - The regression test `LotteryPanel.test.tsx:161` still exists.
- 🟢 **D213 still holds.** `salt` and `commitment` appear only in DTO validation and in fixtures, and `LotteryPanel.test.tsx:90` still checks that the salt is not shown.
- 🟢 **`src/server/points/history.ts` reads the same as in attempt 1, and the scoping is still correct.** This is based on a content match; I had no diff.

### Follow-ups
- Mock `./SiLoteriCardDemo` and `./LotteryBuyDemo` in `page.test.tsx` as well, and check that neither loads in production.
- Still open from attempt 1:
  - an index on `(org_id, draw_id, member_id)`;
  - a guard on the `l.ref::uuid` cast.
