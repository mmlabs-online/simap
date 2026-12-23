## SIM-271: API contract consult (read-only, nothing changed)

All paths are under `/home/user/simap/`.

### Findings
1. **Wrapper order** (`src/server/http/with-auth.ts`): verify, `org_required`, tier check (`forbidden`, no DB), member gate (`member_deactivated`), super-admin write audit, handler. If maintenance only goes "after the member gate", a User or Manager calling a higher-tier route still gets `forbidden`. That breaks AC1 ("every org API call ... `org_maintenance`").
2. **D86 super admin** resolves to tier `admin` (`src/lib/auth/tier.ts`), so `tier !== "admin"` is enough. No separate `access` branch is needed.
3. **Coverage:** `src/app/api/routes-guarded.test.ts` enforces `withAuth` on every `route.ts` except `healthz` and `readyz`. No org route is outside it.
4. **Streams:** both SSE routes (`me/events`, `rooms/[id]/events`) send only `{kind}`, which confirms the ticket note. A reconnect is refused, and `ApiAccessError` stops the client for good (`src/lib/realtime/client.ts`).
5. **apiFetch** (`src/lib/api/fetch.ts`): a 403 other than `org_required` re-mints and resends once. Stream bodies throw at line 64 without a resend. An unknown code maps to `forbidden`.
6. **Cross-org** (`src/ui/points/useCrossOrgTotal.ts`): builds its own `createApiFetch` with a no-op `onAuthLost`. `getToken(rejected)` returns null, so a 403 ends as status `failed` for that org.
7. **`/api/me`** reads settings best-effort, so it is the wrong source for the maintenance flag. The 5-minute announcement re-read applies only `announcement`.
8. **Org switching** in `src/ui/auth/AuthGate.tsx` works only in the `ready` view (`openSwitcher`, `switchTo`, `fetchOrgs`' `setView`). `enterOrg` auto-enters the remembered org.

### Recommendations
**Server**
- **(AC1, AC2)** Use this order: verify, `org_required`, no grant at all gives `forbidden`, member gate (`deactivated`, then maintenance if tier is not admin), route tier check, super-admin audit, handler.
  - `member_deactivated` wins over `org_maintenance`, which wins over the route-level `forbidden`.
  - Side effect: a low-tier call to an admin route now does the gate read. A gate failure there gives 503, and a deactivated caller gets `member_deactivated`.
  - `with-auth.test.ts` around lines 250-269 asserts the gate is not called when the tier check fails, so it must change.
- **(AC1, AC7)** Widen `MemberGate` to `"active" | "deactivated" | "maintenance"`. `deactivated` takes precedence. The many route-test mocks returning `"active"` still compile.
  - Set `ctx.maintenance = true` for admins.
  - The query must return a row when both rows are missing: `select (select status from members where org_id=$1 and sub=$2) status, coalesce((select maintenance_enabled from org_settings where org_id=$1), false) maintenance`.
- **(AC3)** Add `GET` and `PUT /api/org/maintenance`, both `{ tier: "admin" }`. PUT body is `{ "enabled": boolean }`, response `{ "enabled": boolean }` with `no-store`. A bad body gives 400 `invalid_request`.
  - Leave `/api/org/settings` unchanged, since its GET is `user` tier and its PUT is the season contract.
  - In one transaction, ensure the row, lock it, update, and audit `org_settings.maintenance_set` with `{from, to}`. Add the copy for that action in the audit UI.
  - A PUT with the current value should write no audit row ("each change"). Test this.
- **(Admin notice)** Add `maintenance: boolean` to the `/api/me` GET and PATCH body, taken from `ctx.maintenance`. Absent means false on the client.
  - No extra query, and it cannot silently read false.
  - After a PUT, update the toggling Admin's session locally (a session action like `setDisplayName`).
  - Other Admins see the notice on their next load or permission refresh, unless the periodic `/api/me` re-read also applies this field. Pick one explicitly.

**Client**
- **(AC4, AC6)** Add `org_maintenance` to `API_ERROR_CODES`, `ApiAccessCode`, `ACCESS_CODES` and `src/ui/copy/api.ts`.
  - Keep the single re-mint: a just-promoted Admin gets in, and resending is safe because the refusal comes before side effects.
  - Fire an injected `onMaintenance` option (like `onAuthLost`, never a module global inside `createApiFetch`) after the second refusal and on the stream-body path. This covers AC5.
  - Mirror it in `src/lib/api/dev-fetch.ts` and `DevGate.tsx`.
- **(AC4)** The gate handler should re-run `/api/me` (`runCheck`) rather than set the screen directly. A late response from a previous org then cannot put the new org on the maintenance screen.
- **(AC4)** Add a distinct `{ kind: "maintenance" }` view in `viewForMe`, `GateView`, `MeView` and `DevView`, not another `noAccess` code.
  - "Try again" is `check()`.
  - "Switch organization" needs its own org-list fetch and a path that works outside `ready`. It must open the picker or switcher, not `enterOrg`, which would loop back into the same org. This matters on restore, where `orgList` is still null.
- **(AC4)** Add the code to the hand-kept access lists so polls stop and messages stay right:
  - `src/lib/chat/unread-summary-poll.ts`
  - `src/lib/layout-editor/ai-dialog.ts` and `save-errors.ts`
  - `src/ui/notifications/NotificationsProvider.tsx`
  - `src/ui/seats/seat-actions.ts`, `src/ui/requests/requests-state.ts`
  - `src/ui/devices/transfer-device.ts` and `bulk-result.ts`
- **(AC5)** Cross-org needs no change. Add a test that another org's `org_maintenance` leaves the current gate alone and marks only that org `failed`.

### Risks
- **Deploy and rollback (AC7, R2):** the previous image ignores the switch. During a rolling deploy or after a rollback, a switched-on org is open to everyone. The migration must run before the new image, or the gate query returns 503 for every org.
- **Old clients:** an old tab shows "no permission", and its `/api/me` check shows the no-access screen with no "Try again" until reload. The ticket accepts this during a deploy.
- **Push and notifications:** Admin actions during maintenance may still send notifications and Web Push, possibly with org content, to Users (`src/server/push/send.ts`).
- **Time-based data:** lottery and pet battles settle lazily on the next request that sees them, so during maintenance only Admin traffic triggers settlement. The ticket's "run by their normal rules" should not be read as "on time".
- **Stale tokens:** a demoted Admin keeps access until the token expires (at most 60 minutes).
- **Re-mint burst:** each in-flight request re-mints once when the switch turns on. I did not check whether the token store coalesces these; verify it does.

### Open questions
1. Should AC1 cover higher-tier routes (the reorder above), or is `forbidden` acceptable there? I recommend the reorder.
2. Should push notifications to non-Admins be suppressed during maintenance, or recorded as out of scope?
3. Must other Admins' open tabs show or clear the notice without a reload?
