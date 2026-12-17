## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — green.
- `pnpm typecheck && pnpm check:layers` — green.
- `pnpm test` — 987 files passed, 1 skipped; 10382 tests passed, 7 skipped.
- `pnpm build` — not run (no build-affecting change beyond typed TS/copy; typecheck green). Nit only.
- `pnpm test:db src/server/points/history.db.test.ts src/server/points/grants.db.test.ts` (local Postgres, DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres) — 2 files, 18 tests passed. Matches the orchestrator's run; impl-log said it was not run, which the orchestrator has since covered.

### Acceptance criteria
- [x] `GET /api/points/me/history` carries no granter name or id on `grant` rows; other rows unchanged — evidence: `hideGranterOnGrants` in `src/lib/points/history.ts`, applied only in `listOwnHistory` (`src/server/points/history.ts:143-144`); db test "own history hides the granter on grant rows; mission and kudos keep the actor" passes; unit test in `src/lib/points/history.test.ts`.
- [x] Own Cookies history shows "From the system" on grant rows — evidence: `granterText` in `src/ui/points/history-format.ts`, `pointsCopy.history.fromSystem`; `history-format.test.ts`, `HistoryList.test.tsx`.
- [x] Grant celebration reads "The system gave you N cookies" with the reason for any granter — evidence: `celebration-lines.ts` grant case; `celebration-lines.test.ts`; removed copy keys are not referenced (typecheck green).
- [x] New grant notification reads `The system gave you N cookies: "<reason>"`; old payload reads "The system gave you N cookies." — evidence: `src/ui/copy/notifications.ts`; `cookie-copy.test.ts`, `notifications-state.test.ts`; `pointsGranted` payload test in `notifications.test.ts`; `grants.db.test.ts` stored payload `{amount: 20, excerpt}`.
- [x] Admin member history, Manager own-grants, ledger actor and audit row still show or store the real granter — evidence: `memberPage`, `listMemberHistory` and `listGrantedBy` untouched; db test asserts Admin `listMemberHistory` still returns the actor; the existing `grants.db.test.ts` ledger-actor and audit assertions stay green.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `lib` function imported by `server` and `ui` only. R6: no query changes. R7: no auth-path change. R4: the only out-of-plan file is `src/ui/points/HistoryList.test.tsx`, a one-line expectation update that follows directly from the new label, and it is justified in impl-log. No High paths touched.

### Blockers from review agents
None

### Nits (do not block)
- `pnpm build` was not run by the implementer or the reviewer.
- A db test for the reversed-row case (`actor: null` in own history) was changed in `history.db.test.ts`; it is consistent with the D217 change and the row there is a grant.

### Follow-ups (out of scope)
- Ming verification after merge: grant as Admin and as Manager on the hosted app; check the recipient's notification, Cookies history and celebration read as the system.

## Attempt 2 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers` — exit 0.
- `pnpm test` — exit 0 (all green).
- `DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres pnpm test:db src/server/points/history.db.test.ts src/server/points/grants.db.test.ts` — 2 files, 18 tests passed.

### Attempt 2 fix (security-review AC5)
- `granterText(item, member = false)` in `src/ui/points/history-format.ts`: "From the system" for grants only when `member`; the Admin view keeps "From <name>" / "From an administrator". `HistoryRow` passes `member` (`HistoryList.tsx:95`). Only `PointsTabView.tsx:54` uses `variant="member"` (the member's own view; the server already nulls the actor there).
- Tests: `history-format.test.ts › granterText` (both modes) and `HistoryList.test.tsx › grant granter: Admin view shows the real granter, member view shows the system` pass.

### Acceptance criteria
- [x] AC1 own history carries no granter on grant rows: `hideGranterOnGrants` applied in `listOwnHistory`; db test passes.
- [x] AC2 own Cookies history shows "From the system": member-mode `granterText` tests.
- [x] AC3 celebration "The system gave you N cookies": `celebration-lines.test.ts`.
- [x] AC4 notification text and payload excerpt: `cookie-copy.test.ts`, `notifications.test.ts`, `grants.db.test.ts`.
- [x] AC5 Admin history, Manager own-grants, ledger actor and audit keep the real granter: Admin render test shows "From Lan"; db tests green.

### Issues
None. Scope: no new out-of-plan files; `HistoryList.test.tsx` justified in impl-log. No High paths. No rule violations.

### Nits
- `pnpm build` not run.
- Reversal rows in own history still carry the reverser's name in raw JSON (out of scope, follow-up per security-review).

### Ming verification after merge
Grant as Admin and as Manager on the hosted app; check the recipient's notification, Cookies history and celebration read as the system.
