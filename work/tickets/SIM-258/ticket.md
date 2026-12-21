# SIM-258: Cookie gifts: schema, service, API and boards (PTS-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-21 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/560 |

## Goal
A member can give cookies from their own balance to another active member of the same org through the API, so
colleagues can share cookies beyond the free kudos budget.

## Scope reference
`docs/spec-v1.md` §6 PTS-16 *Gift cookies to another member*, the amended PTS constraints (transfer, earned), PTS-08
(Top Hoa Hậu, Kẻ hủy diệt cookie), §4 CookieGift and PointsLedger sources. Decisions D233, D168 (request id), D161 / R6,
R7, R2.

## Scope
- Expand migration: `cookie_gifts` table (org, from, to, amount, message, request id, created at; from ≠ to check;
  unique (org, request id)), ledger sources `gift_sent` (amount < 0) and `gift_received` (amount > 0) in the source and
  sign checks and in the earned/spend views that list sources.
- Server service `src/server/points/gifts.ts`: validate, lock the sender, check balance, write gift + two ledger rows +
  audit + NTF-01 notification in one transaction; idempotent re-send.
- Route handler `POST /api/points/gifts` (body: recipient member id, amount, optional message, request id).
- Validator in `src/lib/validate/`.
- History shows gift rows with the other member's name and the message; boards: `gift_received` in Top Hoa Hậu,
  `gift_sent` in Kẻ hủy diệt cookie.

## Out of scope
- UI (SIM-259), gifts to several members, cross-org gifts, sender take-back, Admin limits or switch.

## Acceptance criteria
- [ ] `POST /api/points/gifts` moves N cookies: the sender's balance drops by N and the recipient's rises by N, with one
  `cookie_gifts` row, one `gift_sent` and one `gift_received` ledger row, one audit row and one notification to the
  recipient, all in one transaction.
- [ ] Refusals: 409 `points_off` while points are off; 422 `self_gift`; 422 `not_found` for an inactive, leaving,
  invited or other-org recipient; 422 `not_enough_points` above the balance; 422 validation for a non-positive or
  non-integer amount or a message over 200 code points (NFC). No 401/403 after a side effect (R7).
- [ ] A re-send with the same request id writes nothing new and returns the first result; two concurrent gifts can
  never take the sender's balance below 0.
- [ ] `gift_received` counts as earned and in Top Hoa Hậu; `gift_sent` is not earned and counts in Kẻ hủy diệt cookie.
- [ ] Both members' histories show the gift with the other member's name and the message; every query is scoped by
  the token's org (R6).
- [ ] Unit tests (validator, refusal order) and DB integration tests (transaction, idempotency, concurrent balance,
  board sums) pass; the migration is forward-only and the previous image keeps working.

## Technical notes
- Files: `db/migrations/<ts>_cookie_gifts.sql`, `src/server/points/gifts.ts` (+ `.db.test.ts`), `ledger.ts`,
  `ranking.ts`, `history.ts`, `src/app/api/points/gifts/route.ts`, `src/lib/validate/…`, notification kind.
- Pattern: `kudos.ts` (other-member write + notification), `music-charge.ts` / `unlock.ts` (balance check + spend).
- Risks: balance race (lock per sender member), keeping the lottery-schema source lists in sync (earned view).

## Test plan
- Unit: validator, refusal order.
- DB: `pnpm test:db` for gifts, ranking and history.
- Manual: two dev members, gift, check both balances and boards.

## Notes / answers from Ming
Ming 2026-12-21 (D233): change the spec and allow gifts; gifts count on the boards ("Tính cả"); only limit is the
balance; optional message + notification.

Plan approved (2026-12-21, Ming: "Duyệt plan SIM-258"; one cycle, no split).

## Handoff
### 2026-12-21 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 61k, api-platform-engineer×1 40k, planner×1 164k; default models)
- Done: consult (db, api), plan.md READY.
- In progress / next: Ming approves the plan (M-257), then `/run SIM-258` resumes at IMPLEMENT.
- Gotchas: runs on the session branch `claude/sweet-cray-m0f504` (not `ticket/SIM-258`); GAME-051 also edits `scripts/schema-check.mjs` and `db/migrations/README.md` (rebase risk).

### 2026-12-21 — claude — DONE
- Agent calls: 4 since approval (implementer×1 126k, reviewer×1 78k, security-ai-generated-code-auditor×1 42k; default models); 7 in total with consult + plan.
- Done: attempt 1 implemented, review PASS, security review no blockers; PR #560.
- In progress / next: Ming reviews and merges PR #560; then SIM-259 (UI).
- Gotchas: session branch `claude/sweet-cray-m0f504` also carries the D233 spec change and both tickets; no Docker, DB checks ran on the system Postgres 16; open decision on Admin reversal of a gift (no sender refund).

