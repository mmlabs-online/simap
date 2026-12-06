## Attempt 1 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — typecheck exit 0; "check-layers: 1515 files, no violations"
- `pnpm test` — exit 0, Test Files 595 passed | 1 skipped (596), Tests 5996 passed | 7 skipped (6003)
- `pnpm build` — exit 0; route table lists `/api/devices/mine/bulk/{placement,return,transfer}`
- `pnpm test:db` (DATABASE_URL=postgres://simap@127.0.0.1:55432/simap) — exit 0, Test Files 43 passed (43), Tests 676 passed (676), including the existing `handoffs.db.test.ts` and `devices.db.test.ts`
- These match the impl-log summary.

### Acceptance criteria
- [x] Only held devices are acted on; others are skipped and never touched; another member's device looks the same as an unknown id (SIM-051). Evidence: services pass tier `"user"` to the cores (`src/server/devices/bulk.ts` bulkReturn/bulkTransfer/bulkPlace), so `hiddenFromActor` maps every device the caller does not hold to `not_found`. `bulk.db.test.ts` › holder return (mixed: another member's, org-inventory and unknown ids are `not_found`, no handoff and no `work_device_return` rows), › "a Manager+ caller skips a device held by another member as not_found", › holder transfer (mixed), › holder place / unplace (`theirs` keeps its placement), › "a Manager+ caller cannot place a device held by another member". `bulk.server.test.ts` › "holder cores always run with tier user and the actor sub".
- [x] Each done device ends in its single action's state with the same audit row (SYS-03). Evidence: the cores are pure extractions; the `git diff -w` of `handoffs.ts`/`devices.ts` shows only the wrapper split, `return { handoffId, me }`, the noop `return`, and `expectedSeatId: opts.expectFirstRead ? dev[0].seat_id : v.expectedSeatId`. The DB tests check the `device_handoffs` row (kind, from, to, requested_by, note, pending), `device.return_start` / `device.transfer_start` / `device.place|move|return` audit rows and their meta. The existing single-action DB tests still pass.
- [x] Bad targets are refused the way the single action refuses them. Evidence: `bulk.db.test.ts` › "to self 422 invalid_recipient; to an inactive member 422 member_not_assignable; nothing written" and › "seat occupied by another member 422 seat_not_yours; disabled room 422 room_disabled; other-org seat 422 not_found; nothing written". Per-device skips: `handoff_pending` (return test) and `seat_has_primary` (place test).
- [x] Org-scoped (R6); 401/403 only from the wrapper (R7). Evidence: every new SQL goes through `orgQuery` with `org_id = $1` (`bulk.ts` recipient and seat lookups). Routes use `withAuth(..., { tier: "user" })` and return only 422/503/200; a missing member row is 422 `not_allowed` before any tx (`bulk.server.test.ts`). `mine-bulk-routes.test.ts` › "...no 401/403 from the handler".
- [x] At most 1,000 ids; body capped. Evidence: validators reuse `ids()`; `device-bulk.test.ts` › "empty -> bulk_empty, 1,001 -> bulk_too_many (before dedupe)…"; the routes call `readJson(req, BULK_BODY_MAX_BYTES)`; `mine-bulk-routes.test.ts` › bad bodies 422.
- [x] Unit and DB tests cover done/skipped per action, a mixed selection and a device held by someone else. Evidence: the tests above; all green.

Ming verification after merge: none (plan: API only; SIM-134.1 adds the UI).

### Scope
- Every product file is in the plan's file list, apart from `src/ui/copy/devices.ts`, which is justified under impl-log "Out-of-plan files". **Judged acceptable**: widening `BulkAction` (a planned change) broke the type of `devicesCopy.bulk.done`, and typecheck must pass. The fix is minimal: a `Record<BulkAction, string>` map, with the old three labels unchanged ("assigned" / "taken back" / "deleted"; only caller is `src/ui/devices/BulkResult.tsx:33`). The import is ui → lib, which R1 allows. No High path.
- `src/lib/devices/types.ts` was not touched; the plan allowed an inline type instead.
- The `work/**` changes (backlog, SIM-134.1 ticket, plan/consult/impl-log) are loop bookkeeping.
- No changed file matches `.github/risk-tiers.yml` `high:`. Tier: Medium.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: routes are the only entry to `src/server/**`; `check:layers` is clean. R2: not triggered (no schema change). R3: no config or secrets. R4: in plan, and the out-of-plan file is justified. R5: checks green and new logic tested. R6/R7: see the criteria above.

### Blockers from review agents
None.

### Nits (do not block)
- `src/lib/validate/device-bulk.ts:2-3` has two separate `import type … from "@/lib/devices/types"` lines. They could be merged.
- Per-device notifications (A1) can mean up to 1,000 `device_transfer_waiting` rows for one recipient in a single batch. This is accepted by the plan; see follow-ups.

### Follow-ups (out of scope)
- `src/ui/devices/bulk-api.ts` response guard accepts only the three Admin actions; SIM-134.1 must extend it (implementer noted this).
- Consider a batched notification kind (needs an R2 migration, High) if Ming finds per-device transfer/return notifications noisy.
