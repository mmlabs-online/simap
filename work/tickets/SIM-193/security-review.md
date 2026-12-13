# Security review — SIM-193

## Attempt 1
Agent: security-ai-generated-code-auditor (code read only; checks run by the reviewer).

Result: no 🔴, no 🟡.

Checked OK: price compare under the item `for share` lock before any write (unlock.ts:99, 112–120, inserts at 124/133); replay by requestId runs first and ignores expectedPrice (unlock.ts:71–91); R6 scoping unchanged (all queries `org_id = $1` from the verified scope); R7 (409 is a domain refusal before any side effect; route unchanged); validator bounds (exact keys, canonical UUID, integer 1..10000; body capped at 1024 bytes); the server never uses expectedPrice as the price; no secrets or logging added.

🟢 1. `src/lib/validate/points.ts:168` hard-codes `10000`; the Admin price validator uses `WARDROBE_LIMITS.priceMax` (`src/lib/validate/wardrobe.ts:36`). Raising priceMax later would make the picker's expectedPrice fail with 400 (fails closed). Derive the bound from `WARDROBE_LIMITS`.
🟢 2. expectedPrice stays optional (accepted scope); follow-up: make it required once every client sends it.

## Attempt 2
Orchestrator check (`git diff f3df1e8d..HEAD`): the only non-test source changes are braces on the 409 `if` in `src/server/points/unlock.ts` (no behaviour change) and the validator bound now read from `WARDROBE_LIMITS.priceMin/priceMax` (closes 🟢 1). The rest is a new DB test and impl-log text. No new security surface; attempt 1 findings stand (no 🔴/🟡).
