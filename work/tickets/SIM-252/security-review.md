# Security review: SIM-252

## Attempt 1

**Verdict: no findings at 🔴 or 🟡. One 🟢 note, which is about rollback, not security.**

I read the files listed in `work/tickets/SIM-252/impl-log.md`. I ran no checks; this review is from reading the code only.

### What I checked

**Rotations sent by the client on layout save (validation):**
- The server's save check is in `src/lib/validate/layout.ts:165-171`. It refuses any rotation outside 0/90/180/270. It then refuses any rotation that is not in the item's `spec.rotations`.
- For the sofa, `spec.rotations` comes from `allowedRotations("sofa")` in `src/lib/sprites/item-spec.ts:141`. That returns `[0, 90, 270]` (`src/lib/sprites/rotations.ts:8,15`).
- So a client cannot save a north-facing (180) sofa, which has no art. A request with that rotation gets `layout_bad_rotation` (422 family) before anything is written.
- The client-side turn helpers (`nextRotation`, `nextRotationOf`) only decide which way the editor turns next. They do not replace the server check.
- `src/lib/validate/layout.test.ts:191-206` covers the cases: 0, 90 and 270 save; 180 is refused; the bounds and overlap checks use the turned 1x2 footprint.
- Custom catalog rows (`custom.<n>`, `libraryKey: null`) have no sit rule, because `sitSpotsOf` returns no spots for a null key. Library rows are looked up in the registry first, so a malformed row cannot override the sofa's spec (`item-spec.ts:205-208`).

**Org scoping (R6) and auth (R7):**
- No server code changed under `src/server/**`. The only server-side change is new tests in `src/server/positions/positions.unit.test.ts:144-158`.
- Sit spots are worked out from the room layout the server loads. That query is scoped with `org_id = $1` from the verified token (`src/server/positions/positions.ts:48-51`).
- A request to sit on a tile that is not a sit spot is still refused with 422 `position_invalid`. The new test checks this for the tile east of the sofa.
- No new route handlers, auth paths or SQL. No migration.

**Secrets (R3):**
- `scripts/sprites/sofa-vertical.mjs` reads no `process.env`, makes no network calls and starts no child processes.
- The `package.json` script is a plain `node` call.
- The atlas files (`public/sprites/office.png` / `office.json`) and the fixture JSON contain frame data only.
- No credentials or env values anywhere in the diff.

### Findings

- 🟢 Note: `src/lib/sprites/rotations.ts:15`. Before this change the sofa only allowed rotation 0. If a deploy is rolled back after an Admin has saved a sofa at 90 or 270, the previous image's validator may refuse that layout when it next re-validates or re-saves it. This is not a security issue. It touches the "previous image keeps working" rule in R2 only loosely, because there is no schema change. The fix, if wanted: in the PR, say that a rollback needs the turned sofas set back to 0 first. Or accept the risk, since rollbacks are rare.

### Follow-ups (out of scope)
None from the security side.
