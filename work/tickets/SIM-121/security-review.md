# Security review — SIM-121

## Attempt 1
Agent: security-ai-generated-code-auditor. Read-only. **Verdict: PASS**: no 🔴 findings, one 🟡 should-fix.

- 🟡 **The README says concurrent first-member inserts are safe, but one of them can fail** (`db/migrations/20261208130000_seat_sets_harden.sql:44-47`, `db/migrations/README.md:202-203`).
  - The old seed used `on conflict do nothing` with no target, so the name index `seat_sets_org_name_key` also absorbed a conflict. The new seed names only the partial default index.
  - Two concurrent first members of a new org can both pass `where not exists`. The second then gets 23505 on the name index, so its member insert fails.
  - The window is narrow, the failure can be retried, and there is no data loss and no cross-org effect. It is still a behaviour change, the README claims this case is safe, and there is no concurrency test.
  - Confidence: medium; the agent read the code and did not run anything.
  - Fix: take a per-org `pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text))` in `seat_sets_seed`, add a parallel `addMember` DB test, and fix the README wording.
- 🟢 **Functions run with the caller's rights.** Neither function is SECURITY DEFINER (`harden.sql:19`, `:41`), so there is no escalation or `search_path` hijack risk. `search_path` is not pinned, like every other function in the project.
- 🟢 **Org scoping (R6) holds.** The seed only touches `p_org`, which comes from `new.org_id`. The guard also refuses moving the default set to another org (`harden.sql:28`).
- 🟢 **Ordinary app paths cannot get around the guard.**
  - No code in `src` deletes rows from `seat_sets` or writes `is_default` / `org_id`. `edit.ts:188` updates name, mode, keys and hidden only.
  - The guard fires for every role on DELETE and on UPDATE of `is_default` / `org_id` (`harden.sql:36`).
  - Remaining ways around it: TRUNCATE (documented), and disabling the trigger or `session_replication_role`. Those need the table owner or a superuser, so this is accepted.
- 🟢 **R2 expand-only.** The migration adds one function and one trigger and replaces one function body with the same signature. There are no table changes. Schema-check covers the previous image's paths (`scripts/schema-check.mjs:2893-2940`).
- 🟢 **No data loss and no unsafe defaults.** The pre-check fails before anything changes, the migration runs in one transaction, and `lock_timeout` is 5s. A name clash now raises an error instead of silently leaving the org without a default; this is tested.
- 🟢 **No secrets.**

Follow-ups:
- A future org-purge migration must drop or disable the trigger, as the README already notes.
- Optional project-wide hardening: `set search_path = public, pg_temp` on every plpgsql function.
