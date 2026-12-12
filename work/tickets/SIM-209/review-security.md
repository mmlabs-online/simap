# SIM-209 security review

Security review of SIM-209: no blockers. I had no git or Bash tool, so I could not run `git diff`. I checked the changes by reading and grepping the files directly, and the "no product code changed" check below rests on the impl-log and my greps, not on a diff.

🔴 Blockers: none.

🟡 Should-fix: none.

🟢 Notes
- **Product code:** the impl-log (/home/user/wt-SIM-209/work/tickets/SIM-209/impl-log.md:5-8, 29) lists only the five test files you named, with no out-of-plan files. My greps found no stray references to the old email patterns in `src`. The only new definition is `testEmail` at `src/test/db/fixtures.ts:27`. I couldn't confirm independently that no product file changed.
- **Secrets and personal data:** the new emails are `member-<n>@simap.example`. That is a counter on the reserved example domain, with no real addresses, tokens or keys. `sub` is still `randomUUID()` (`fixtures.ts:30`). The new test `fixtures.db.test.ts:30-32` asserts the email does not contain the sub, which stops uuid-derived identifiers leaking into emails.
- **Authorization and visibility tests:** the other three files only swap the email argument for `testEmail()`:
  - `photo.db.test.ts:51-52`
  - `chat-images.db.test.ts:510-511`
  - `library.db.test.ts:242-253, 278-279`
  
  The cross-org setup in `library.db.test.ts` is unchanged. It still has the same sub in two orgs and a different sub in the other org, and the role, status and org_id arguments are the same. No assertion, `expect` or scoping logic was removed or relaxed. No test reads the old `@x.test` emails.
- **Counter scope:** `memberSeq` (`fixtures.ts:24`) is module-level, so it is unique within one test file's module instance. It could only collide if a test inserted the same email twice in one org and the schema enforces unique emails. The 10x repeated-run loop and the full `pnpm test:db` run in the impl-log passed, so I see no risk. I did not run the checks myself.

## Orchestrator check (2026-12-12)
`git diff --stat origin/main...HEAD`: only test files (`src/test/db/fixtures.ts`, `src/test/db/fixtures.db.test.ts`, `src/server/{members/photo,chat/chat-images,music/library}.db.test.ts`) and `work/tickets/SIM-209/*` changed. No product code.
