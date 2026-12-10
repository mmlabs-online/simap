# Review — SIM-197

## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (oxfmt, 2194 files, no diffs).
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2086 files, no violations".
- `pnpm test` — exit 0, Test Files 817 passed | 1 skipped; Tests 8356 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0, route table printed, no errors.
- `pnpm test:db` (local Postgres 16, `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`) — exit 0, Test Files 66 passed; Tests 1066 passed (matches impl-log).

### Acceptance criteria
- [x] An Admin saves the three prices; out-of-range or non-integer values are 422 with field errors — evidence:
  `validate/points.test.ts:74` (0 and 1000 ok; -1, 1001, 1.5 -> field `points`), `validate/points.test.ts:54` (one or two
  price keys or a string price -> 400 `body`; 14/16/17/19 key sets ok), `admin-points-routes.test.ts:132-152` (PUT
  1001/-1/1.5 -> 422 `invalid_points`, 0 -> 200, partial trio -> 400, 14+2 keys without prices -> 200),
  `settings-write.db.test.ts:94` (0/5/1000 saved and read back). UI field errors: `points-state.test.ts:140`
  (1.5, -1, 1001, empty -> field error). Validator: `src/lib/validate/points.ts:76-100`.
- [x] Each Save writes one audit row with old and new values — evidence: `settings-write.db.test.ts:94` (one
  `points.settings_update` row, `meta.changed` = the three keys with `{old,new}`; a repeat Save with no change writes
  none; the other org gets no row). Passed in my `pnpm test:db` run.
- [x] Members read the prices through the public settings read; Managers and Users cannot change them (wrapper 403) —
  evidence: `history.test.ts:69`, `points-routes.test.ts` (GET `/api/points/settings` returns 1/1/2, limits absent),
  `points-member-api.test.ts` (`settings()` rejects missing/fractional/out-of-range/string prices, accepts 0).
  Write path unchanged at `tier: "admin"` (`src/app/api/admin/points/settings/route.ts:36`); `admin-points-routes.test.ts:69`
  sends the now 19-key `POINTS_DEFAULTS` as a Manager and gets 403 before any service call. A User ranks below Manager
  in the same tier wrapper.
- [x] The page is keyboard operable, labelled, and works at 390 px — evidence (static; manual run not done by
  implementer or reviewer): Music group reuses `Group` (fieldset/legend) and `NumberField` (native `<input>` with
  `<label for>`, hint and error in `aria-describedby`) at `PointsSettingsView.tsx:202-210`; one column below `sm`
  (`grid grid-cols-1 gap-4 sm:grid-cols-3`, line 206), same as the existing groups; "Free" hint at line 108.
  `PointsSettingsView.test.tsx` asserts 14 controls each with a matching `<label for>`, 14 unique labels and 6
  fieldsets/legends. The visual 390 px pass belongs in Ming's post-merge check below.

Ming verification after merge (carry into the PR):
- On the hosted app, as an Admin open Configurations → Cookies, change the three prices, Save, reload and see them kept;
  as a User open `/api/points/settings` and see the new prices. While there, glance at the Music group at 390 px.

### Scope
- Every changed file is in the plan's file list except `src/ui/points/PointsSettingsView.test.tsx` and
  `src/ui/points/points-api.test.ts`, both justified under impl-log "Out-of-plan files" (existing count assertions
  11->14, 5->6, 14->17/19 broken by the new keys). No High path touched. No migration (columns from SIM-194).
- Q1 default (a) honoured: 14 and 16-key PUTs still save and keep stored prices (validator test, route test, DB test).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `ui` imports only `@/lib/points/settings` and copy; check:layers green. R2: no schema change.
R6: writes and reads go through `orgQuery` with `org_id` (unchanged code). R7: 400/422 come from the validator before
the transaction; auth codes only from the wrapper. R3: no config. R4: no charging or lounge UI. R5: checks green, new
logic tested. D36: copy in `src/ui/copy/points.ts`.

### Blockers from review agents
None (`security-review.md`: no blockers).

### Nits (do not block)
- 💭 `src/ui/points/points-state.ts` `musicPriceIsFree`: "00" is accepted as 0 by `parseNumber` (`WHOLE = /^[0-9]+$/`)
  but does not show the "Free" hint. Could use the parsed value instead of the text.
- 💭 No test renders the view with a 0 price to assert the "Free" hint text; covered only through the pure helper.
- 💭 `points-member-api.ts` `readSettings` now rejects a public settings body without prices (security-review note);
  harmless because UI and API ship in one image.

### Follow-ups (out of scope)
- None.
