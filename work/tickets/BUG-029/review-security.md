# BUG-029 security review

BUG-029 security review. Result: no blockers found, with one gap. I could not run `git diff` because this session has no Bash tool. I confirmed "no product code changed" only from `impl-log.md`, so the orchestrator should run `git diff --stat main...ticket/BUG-029` and confirm only the two test files and `work/tickets/BUG-029/` changed.

🔴 None.

🟡 Not verified from here
- Whether product code changed. `work/tickets/BUG-029/impl-log.md` says only the 2 test files and the impl-log were touched (+50/-7), and says the paging test passed with no product change. That is the log's claim, not something I checked.

🟢 Verified
- **Secrets and personal data:** the added values are synthetic. Emails are `a.vis@`, `b.vis@`, `e-a@`, `an.own@` and `Binh.Other@` at `simap.example`, plus `binh.le@simap.example`. The names "Nguyễn Văn Ân" and "Bình" are generic. The `secret` loop variable at `layout.db.test.ts:1082` is an existing test variable holding MACs, not a credential. Grep found no new tokens or keys.
- **D69 assertion is not weakened:** `manage.db.test.ts:510-518`.
  - B's email is set to `e-a@simap.example` and the query is `q: "E-A"`.
  - A user sees only `[a]`.
  - A manager sees `[a, b]`, sorted.
  - This is a strict equality in both directions.
  - The old test at line 497-507 now compares user and manager results with fixed emails, so it is deterministic.
  - Line 564-592 still asserts that a user's `q` on another member's email matches nothing and that managers and admins see all emails. It was not weakened.
- **Fixed fixture emails** at `manage.db.test.ts:454-462` remove the flaky collision between random-uuid emails and `q: "E-A"`. They do not hide the D69 behaviour, because the new test covers it explicitly.
- **Tied-names paging test** at `manage.db.test.ts:520-546` checks both the `user` and `manager` tiers and expects id ascending order. It is a bounded loop (10 pages) with a total-and-complete assertion, which is sound.
- **Audit ordering** at `layout.db.test.ts:1404` is `order by created_at, id`, which is test-only and deterministic.
- The log's evidence is plausible: it records a failing-before reproduction and 50/50 green runs.

Files:
- /home/user/wt-BUG-029/src/server/members/manage.db.test.ts
- /home/user/wt-BUG-029/src/server/layout/layout.db.test.ts
- /home/user/wt-BUG-029/work/tickets/BUG-029/impl-log.md

## Orchestrator check (2026-12-11)
`git diff --stat origin/main...HEAD`: only `src/server/layout/layout.db.test.ts`, `src/server/members/manage.db.test.ts` and `work/tickets/BUG-029/*` changed. No product code. The 🟡 is closed.
