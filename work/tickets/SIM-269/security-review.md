## Attempt 1
security-ai-generated-code-auditor, 2026-12-23 (condensed by the orchestrator, not verbatim). Static read, no tests run.
No 🔴 or 🟡 findings.
- 🟢 `src/server/points/event-hold.ts:102`, `src/server/identity/sync.ts:124`: the member sync locks members in no fixed order, so it can deadlock with a hold; Postgres aborts one, the hold rolls back whole and a retry is safe. Follow-up: `order by id` in the sync.
- 🟢 `event-hold.ts:117`: a hold that finds no cookies stores nothing, so a delayed re-send of that request can perform a real hold later. Undone with Return.
- 🟢 `event-hold.ts:82`: the audit count in a one-member org shows only that the balance was positive.
- Checked, no issue: Admin only, R6, double hold, double return, spend race, bound parameters, R7, PTS-10, migration, secrets.
- Not covered: dev demo, copy, `event-hold-api.ts`, schema-check, test bodies.
- Follow-up: SIM-264 stakes must lock both members `for no key update` in id order.
