## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1583 files, no violations".
- `pnpm test` — exit 0, Test Files 622 passed | 1 skipped; Tests 6399 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres, throwaway DB) — exit 0, Test Files 45 passed; Tests 694 passed.
- `pnpm schema:check` — exit 0, "schema check ok"; all 13 new "28 effects …" lines pass (default `{}`, null 23502,
  valid lists accepted, `{Snowfall}`, `{""}`, `{"a b"}`, `{"a,b"}`, `{NULL}`, `{snow_fall}`, `{9tet}`, 33-char key,
  9 elements, `{{snowfall}}` refused 23514 `org_settings_effects_check`) plus "1 later run applies org_settings_effects".
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- (`pnpm migrate` against the local DB not run: stale local history, unrelated; schema:check and test:db apply the new
  migration to fresh databases.)

Results match impl-log.md.

### Acceptance criteria
- [x] After migrate, every org reads effects `[]`; the previous image keeps working — evidence: migration is
  `add column effects text[] not null default '{}'` + a format check only (db/migrations/20261207090000_org_settings_effects.sql);
  `org-settings.db.test.ts` › "SIM-141 old-image insert (org_id, season) reads effects []", › "no row -> {season:null, effects:[]}";
  schema:check "28 effects default '{}' for a row inserted without it"; migrate:smoke ok.
- [x] Admin PUT with effects stores them; Manager/User 403 from the wrapper; no cross-org read/write — evidence:
  `org/settings/route.test.ts` › "user and manager -> 403 forbidden, setOrgSettings not called", › "admin PUT {season, effects} -> 200, scope o1, sub s1, effects passed";
  `org-settings.db.test.ts` › "set effects then read them back", › "org isolation …" (A's effects survive B's write);
  all queries via `orgQuery(…, scope, …)` (src/server/org-settings/org-settings.ts).
- [x] Unknown / undefined effect → 422; `{season}`-only PUT keeps the stored effects — evidence:
  `validate/season.test.ts` › "effects not offered -> field effects"; `route.test.ts` › "unknown / undefined effect -> 422 invalid_effect, setOrgSettings not called",
  › "admin PUT {season} only -> setOrgSettings gets no effects key"; `org-settings.db.test.ts` › "{season}-only save keeps the stored effects".
- [x] A Save that changes season or effects writes exactly one audit row with old and new values — evidence:
  `org-settings.db.test.ts` › "one audit row per save with from/to and effects_from/effects_to", › "a failed write leaves no org_settings row and no audit row",
  › "two concurrent first writes: the audit metas chain".
- [x] `/api/me` returns only effective effects; None returns none — evidence: `season.test.ts` › "effectiveEffects: …" (2 tests);
  `me/route.test.ts` › "effects field" block (GET, read failure -> `[]` + one `org_season_read_failed` log, super-admin, PATCH, refusal never reads);
  `org-settings.db.test.ts` › "getOrgSettings returns effective effects (None, stale key, undefined key)".

Ming verification after merge (carry to the PR):
- After the release with this migration deploys: the migration applied on the shared Postgres without a lock timeout
  (deploy log), and the Theme page of an org with Christmas still saves (`{season}`-only PUT returns 200).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: only `src/app/api/**` imports `src/server/org-settings`; `src/lib/season.ts` / `src/lib/validate/season.ts` stay pure; check:layers clean.
- R2: new forward-only, expand-only migration (constant default, no backfill, `set local lock_timeout`), README entry added; no applied migration edited.
- R6: org id only from `ctx.scope`, never from the body (validator allow-list `{season, effects}`); admin tier via `withAuth`.
- R7: 400/422 returned before `getPool()` and any write; 401/403 only from the wrapper.
- R4: every changed product file is in the plan's file list. The one deviation (dropping `array_position(effects, null) is null`,
  which would raise 0A000 on a 2-D array) is recorded in impl-log; NULL elements are still refused by the regex, pinned by schema-check `{NULL}` -> 23514.
- R5: green checks; new logic has unit, route and DB tests.

### Blockers from review agents
<Filled by the orchestrator from security-review.md, if any.>

### Nits (do not block)
- db/migrations/README.md entry lists "no NULL element" as a separate rule; it is now enforced by the text regex rather
  than its own clause (the migration header says so). Accurate in effect; wording only.
- `getOrgSeason` is now used only by tests (kept on purpose per plan step 5); a later cleanup could drop it.

### Follow-ups (out of scope)
- SIM-142: client parsing of `effects` (`src/lib/identity/flow.ts`, `src/lib/session.ts`, `src/ui/theme/theme-api.ts`) via `parseEffects`.
