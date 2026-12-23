**SIM-271.1 API consult (read-only). Paths are under /home/user/simap.**

**Findings**
- The server side is ready.
  - `src/app/api/org/maintenance/route.ts` has Admin-only GET and PUT. Both return `{enabled}` with `no-store`, and the PUT body is exactly `{enabled: boolean}`.
  - `ctx.maintenance` (`src/server/http/with-auth.ts:111`) is set from the member gate. The gate fails closed with 503, so an absent value reliably means off, unlike the best-effort season read.
- `body()` in `src/app/api/me/route.ts:25` serves GET (member and super_admin) and PATCH, so one conditional spread covers all of them.
- The client copies `/api/me` fields one by one. The new field has to be added in:
  - `MeResult.me`, the ready `MeView`, `readMeResult` and `viewForMe` in `src/lib/identity/flow.ts`
  - the ready `DevView` in `src/lib/identity/dev-flow.ts:10`
  - `src/lib/session.ts`
  - the session builders at `src/ui/auth/AuthGate.tsx:268` and `src/ui/auth/DevGate.tsx:138`
- TypeScript will probably not catch a missed `DevView` or session field, because the fields are optional.
- `setDRAFT` patterns aside, `ShellActions` (`src/ui/session.tsx:6`) is wired separately in both gates, so `setMaintenance` must be added in both.
- "Refresh permissions" re-runs `/api/me` without a new generation in `AuthGate`, so a mounted maintenance page keeps its old GET result.

**Recommendations**
1. **`/api/me` (AC3).** Add `...(ctx.maintenance && { maintenance: true as const })` in `body()`. Only Admins can have it while it is on, so no extra tier check is needed. Parse with `obj.maintenance === true`, and carry it as `maintenance?: true` through the view and session.
2. **Shell action (AC3).** Use `setMaintenance(orgId, on)` and apply it only when `cur.session.orgId === orgId`. A PUT that settles after an org switch must not mark the new org.
3. **Page client.** Add `src/ui/maintenance/maintenance-api.ts`, modelled on `src/ui/theme/theme-api.ts`.
   - Results never throw, and `signed_out` maps to `unauthenticated`.
   - GET requires a boolean `enabled`, otherwise `internal`.
   - A 2xx PUT with an unreadable body returns the sent value.
4. **Error mapping (AC2).**

| Answer | Page behaviour |
|---|---|
| 400 `invalid_request`, 500 `internal`, 503 `unavailable`, network error | Error through the existing API copy, then re-read (item 5) |
| 403 `forbidden` (Admin demoted) | Show the error and keep the stored state |
| 403 `org_maintenance` (demoted while it is on) | Already handled: `onMaintenance` leads to the maintenance screen, no page code needed |
| 403 `member_deactivated`, `org_required`, 401 | Existing `apiFetch` and gate behaviour; no new codes |

5. **Lost response (AC2, "shown state as stored").** A network error or 5xx on PUT does not prove that nothing was written.
   - After a failed PUT, GET once.
   - If GET answers, show its value and update the session notice. If it equals the requested value, treat the save as done; otherwise show the error.
   - If GET also fails, do not claim either state. Show "could not confirm" with a Retry that reloads.
   - Re-sending the PUT is safe: it sets an absolute value, and the same value writes no audit row (A5).
6. **Keep page and notice consistent (AC1, AC3).**
   - Call `setMaintenance` after a successful page GET as well as after PUT.
   - Reload the page's GET when `session.maintenance` changes.
   - Make the setter a no-op when the value is unchanged, so this cannot loop.
7. **Saving.** Disable the control while a save is running, and show the new state only after the server answers (no optimistic flip). The confirmation applies only to turning on.
8. **Tests (R5).**
   - `/api/me` with a `"maintenance"` gate and an Admin: GET and PATCH include the field.
   - Gate `"active"`: the field is absent, so the existing exact-body tests stay valid.
   - `flow` and `dev-flow` pass it through.
   - Client: lost response followed by GET with the value on, off, and failing.
   - The org-id guard on the setter.

**Compatibility**
- The change is additive: no migration, no new error code, no version bump.
- A new client against an older server reads off. An older client ignores the field.
- The other `/api/me` readers (chat, kudos, my-seats, `useMyCharacter`, `ProfileTab`, announcements) pick their own fields. I saw this from their call sites and did not read each parser.

**Risks**
- A `/api/me` request that started before the PUT and lands after `setMaintenance` can briefly restore the old notice. It corrects itself on the next load or refresh. I would accept this; bumping `seq` in the setter would drop legitimate re-checks.
- The announcements provider also polls `/api/me` but does not update `session.maintenance`. This matches A4; wiring it in would be outside scope (R4).
- Another Admin's stale page can send a value that is already stored. It returns 200, writes no audit row, and leaves the page correct.

**Open questions**
- None blocking. For the planner: item 6 lets another Admin's notice update when they open the Maintenance page, slightly earlier than A4 states. I see this as compatible with A4.

(Ignore the stray words "`setDRAFT` patterns aside" in the Findings; the point is only that `ShellActions` needs the new action in both gates.)
