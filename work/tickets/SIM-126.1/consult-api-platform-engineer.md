# Consult: api-platform-engineer (2026-12-03)

**Findings**
- The dry-run route (`dry-run/route.ts`) is a clean template: gate (`canCreate`) → pool check → `readBytes` → service, with `withAuth({tier:"user"})`. The confirm route can copy it.
- `dryRunImport` mixes parsing with the facts read. For confirm, extract the shared prefix (decode, parse, header, normalize) into one helper returning either an `ImportResult` refusal or `phase1`, so dry run and confirm cannot drift on 422 codes.
- `loadImportFacts(..., {lock:true})` exists. `inTx` (`devices/tx.ts`) maps 23505 to 409 via `deviceConflict` and handles `Abort`. `Refusal.code` lacks `import_invalid`; the dry run uses its own `ImportResult`.

**Recommendations**
1. Response: 201 `{ created, assigned, inventory, warnings }`, `Cache-Control: no-store`. Reuse the dry-run warning shape (row, column, code), recomputed in the transaction. A member deactivated since the dry run → existing `owner_not_found` warning. Pick one naming scheme for counts (match dry-run `summary` or `created/...`) and say why.
2. 422 vs 409: 422 `import_invalid` when phase 2 finds any error, no row detail (UI re-runs the dry run). Pre-parse refusals keep dry-run codes. A unique race → 409 `inventory_taken`/`mac_taken`/`serial_taken` after rollback (rare: D129 nulls duplicates at validation; only single creates skip the import lock). Add `import_invalid` to the refusal union (422).
3. R7 order: `withAuth` → `canCreate` 422 → pool 503 → body read/parse → transaction. No 401/403 after the first write. Timeouts and advisory lock before the facts read; the importer's member id from `actorMemberId` inside the transaction.
4. Double submit: the advisory lock serializes; the second confirm re-validates, sees `inventory_taken` everywhere → 422 `import_invalid`. No `Idempotency-Key` (out of scope). Document; UI (126.2) disables the button and re-runs the dry run on `import_invalid`.
5. `apiFetch` re-sends once on 401/403 — safe only because the gate precedes any write.

**Risks**
- `lock_timeout` 5s → 55P03: map to 409 `import_busy` or 503, not a bare 500.
- Check the 30s statement timeout on 1,000 rows.

**Open questions**
- Deactivated-owner warning: reuse `owner_not_found` or a new code?
