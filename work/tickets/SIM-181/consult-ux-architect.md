## Consult report: SIM-181 (Configurations -> Announcements page)

Scope read: `work/tickets/SIM-181/ticket.md`, `work/tickets/SIM-179.1/ticket.md`, `work/tickets/SIM-179/plan.md` (API contract), `work/tickets/SIM-180/ticket.md`, spec NTF-02 and SHL-05, and the Configurations, nav and Points UI code. I changed nothing.

### Findings

1. **SIM-179 is already in this tree, SIM-179.1 is not.**
   - Present: `src/lib/announcements/types.ts` (`AdminAnnouncement`, `AnnouncementHistoryPage`, `ANNOUNCEMENT_LIMITS`), `src/lib/validate/announcement.ts` (`validateAnnouncementPublish`, `parseAnnouncementHistoryQuery`) and `src/server/announcements/announcements.ts`.
   - Absent: `src/app/api/announcements/**` and the `/api/me` `announcement` field.
   - The HTTP contract SIM-181 builds on is `work/tickets/SIM-179/plan.md:154-162`:
     - POST `/api/announcements` takes `{requestId, title, versionLabel?, body}`. It answers 201, or 200 on a replay, plus 400 `invalid_request`, 422 `invalid_title` / `invalid_version_label` / `invalid_body`, and 409 `not_allowed`.
     - GET `/api/announcements?limit&cursor` returns `AnnouncementHistoryPage`. Its default limit is 20 and its maximum is 50.
     - POST `/api/announcements/[id]/withdraw` answers 200, 404 or 409 `not_current`.
   - There is no "current announcement" endpoint for admins. The page must derive it from history: the first item with `current === true` (types.ts:28). The newest item may be withdrawn, so check the flag, not the position.

2. **The 422/409 error codes are missing from the UI error table.**
   - `src/lib/api/error.ts` (`API_ERROR_CODES`, line 1 onward) has no `invalid_title`, `invalid_version_label`, `invalid_body` or `not_current`.
   - The only matches for those codes in `src` are the SIM-179 validator, server module and tests.
   - `apiErrorMessage` (`src/ui/copy/api.ts:161-165`) turns an unknown code into the generic `internal` text, and the typecheck forces copy for every new code (`api.ts:4`).
   - SIM-179.1 will almost certainly add these codes to `API_ERROR_CODES` and `api.ts`. If it doesn't, SIM-181 must. Settle which ticket owns it.

3. **The nav has a numbering conflict.**
   - The ticket and spec call Announcements "sixth", after Points (spec SHL-05, `docs/spec-v1.md:1172-1173`).
   - The code already has six children, with Music added: deviceTypes, mapItems, characters, theme, music, points (`src/lib/nav.ts:57-70`). Announcements would be the seventh.
   - The order (after Points) is still right. Flag the wording mismatch.

4. **Files to touch for the new nav entry.**
   - `src/lib/nav.ts`:
     - Add `"announcements"` to `NavId` (line 4) and to `ConfigChildId` (line 26).
     - Add a `ANNOUNCEMENTS_PATH = "/configurations/announcements"` constant beside `POINTS_PATH` (line 52).
     - Add a child with `minTier: "admin"` and an icon from `src/lib/icons`. Check that a megaphone or campaign icon exists, or reuse the sparkle icon SIM-180 needs.
   - `src/ui/copy/shell.ts:72-73`: nav label.
   - `src/ui/copy/configurations.ts:13`: a description. This is `satisfies Record<ConfigChildId, string>`, so it is compile-enforced.
   - Update the tests that list the children:
     - `src/lib/nav.test.ts:79`, `91` and `144`
     - `src/ui/AppShellView.test.tsx:459`
     - `src/ui/NavGroup.test.tsx:42`
     - `src/ui/configurations/ConfigurationsView.test.tsx:19`
   - The group sidebar, rail menu and mobile cards are all data-driven from `CONFIGURATION_CHILDREN`. `ConfigurationsView.tsx:33-50` renders cards from `items`. No per-surface code is needed.

5. **Page route and mount.**
   - Add `src/app/(app)/configurations/announcements/page.tsx`, a thin wrapper like `points/page.tsx:1-5` that renders `<AnnouncementsPage />` imported from `@/ui`.
   - Export it from `src/ui/index.ts` (the Points export is at line 40).

6. **The ticket's file path does not match repo convention.**
   - The ticket says `src/ui/config/announcements/*`. No `src/ui/config/` directory exists. Feature folders are flat (`src/ui/points/`, `src/ui/music/`, `src/ui/configurations/`).
   - Use `src/ui/announcements/`. The ticket-named copy file `src/ui/copy/announcements.ts` is fine, but SIM-180 also lists it. Both tickets will create it, so a merge conflict is likely.

7. **Admin gating pattern to copy.**
   - `PointsSettingsPage.tsx:23-39` checks the tier from `useSession()`. Below Admin it renders a view with `access="forbidden"` and mounts no data hook.
   - It then splits into a loaded component that uses `useApiFetch` and `useLoaded`.
   - `ConfigurationsView.tsx:17-28` shows the forbidden markup (a `role="alert"` card).
   - Copy `canManagePoints` into a small `canManageAnnouncements`.
   - Hiding is UX only. The routes enforce Admin (SIM-179.1 AC1).

8. **Patterns to reuse.**
   - API client: copy `src/ui/points/points-api.ts:1-86`. It returns `{ok, value} | {ok:false, code}`, never throws, maps `ApiAccessError` and reads `error.code` from the body.
   - Request id: `src/ui/points/request-id.ts:1-14`.
     - `submitOutcome` and `nextRequestId` keep the same id after an unknown outcome (network error or 5xx) and mint a new one after a definite answer (2xx or 4xx).
     - `GrantPointsDialog.tsx:112-136` and `157-182` show the usage: a ref holding the id, a `busy` ref guarding double submit, and `crypto.randomUUID()`.
     - It lives in `ui/points/`. Importing it across feature folders is allowed (ui to ui), but moving it to a shared location is cleaner.
   - Paging: `usePointsHistory.ts:27-76` is the "Load more" cursor hook, with a stale-answer guard and `appendUnique` (imported from `../members/members-state`). It is typed to `PointsPage`. Copy it or generalize the type. The history's `{items, nextCursor}` shape matches.
   - Dialog: `EntityFormDialog` (`src/ui/EntityFormDialog.tsx`, with `DialogField` and `DialogTextarea`) is the only dialog primitive. `src/ui/music/DeleteDialog.tsx:18-39` is a confirm dialog built on it. Use that for the publish confirmation.
   - Counters: `GrantPointsDialog.tsx:75-80` shows the hint-plus-counter row.

9. **Counting and limits.**
   - The server counts code points, not UTF-16 units: `[...s].length` after NFC and trim (plan line 213).
   - The client counter must use the same rule, or an emoji will show a wrong count. `maxLength` on inputs would count UTF-16 units, so don't rely on it.
   - Prefer calling `validateAnnouncementPublish` from `@/lib/validate/announcement` on the client. It is a lib module, allowed from ui, and `src/ui/points/PointsSettingsPage.tsx` already imports `@/lib/points/settings`.
   - Reuse the validator's `invalid_title`, `invalid_version_label` and `invalid_body` codes to show per-field messages before sending.
   - Note the validator rules:
     - A blank version label becomes `null`.
     - Title and label are single line (control characters are refused).
     - The body keeps `\n` and `\t`.
   - SIM-179.1 will also add a `\p{Cf}` refusal (bidi and zero-width characters) to this validator. Importing the shared validator picks it up automatically.

10. **Banner preview and the shared view.**
    - SIM-180 (BACKLOG) specifies `src/ui/shell/AnnouncementBanner.tsx` (ticket lines 26-31 and 50), with these features:
      - label "What's new" and a sparkle icon
      - version chip
      - the first two body lines with "Show more" and "Show less"
      - "- " list lines
      - `https://` links that open in a new tab with no referrer
      - a close button
    - SIM-181 needs a presentational preview. Neither SIM-180 nor SIM-181 may import the other's shell component by accident.
    - Recommendation: put a pure `AnnouncementBannerView` and a body formatter (list lines and links, no HTML) in `src/ui/announcements/`, taking `{title, versionLabel, body}` and props such as `onClose` (optional), `expanded` and `interactive`. SIM-180 wraps it for the shell. The preview renders it without the close button.
    - The ticket allows "a shared view component" if SIM-180 is not merged. That is the case now, and SIM-180 is in BACKLOG, so SIM-181 would own the first version. Agree on the name and path at PLAN.
    - The body formatter should live in `src/lib/` (pure code), so SIM-180 and SIM-181 test it once.
    - Plain-text rendering means JSX text nodes only, never `dangerouslySetInnerHTML`. The link check must accept `https://` only. The `rel` attribute is `noopener noreferrer`.
    - The preview must be inert: no landmark region duplicating the real banner, and no `role="region"` named "What's new" if a real banner is mounted on the same page, because the shell banner appears on every page. Two regions with the same name on this page would confuse screen readers. Use a differently named container (for example "Preview") or `aria-label` the preview separately.

11. **Confirmation and request id semantics.**
    - Confirmation text is fixed by spec (`docs/spec-v1.md:1323-1324`): "Every member of <org> will see this banner. A banner they closed will show again with this text." Interpolate the org name. Check what the session exposes (for example `useSession()`).
    - One request id is generated per publish attempt and kept until a definite answer. Reset the form on success. Keep the form and the id on an "unknown" outcome so a retry replays (200 replay, first result).
    - Edge: if the Admin edits the text after an unknown outcome and retries, the server returns the first row silently (plan line 292). Safer: regenerate the id whenever the draft changes after an unknown outcome. This is not specified, so ask in Open questions.
    - A 409 `not_allowed` on a publish means another Admin used the same id. This is very unlikely with a random UUID. Show a generic message.

12. **Withdraw behaviour.**
    - After a 200, refresh the list (reload history) or patch the local item (`current=false`, `withdrawnAt`).
    - A 404 or 409 `not_current` means someone published a newer one or this one is stale. Show a clear message ("A newer announcement replaced this one") and reload.
    - An "already withdrawn" answer is a 200, so the UI needs no special case.
    - Withdraw should also use a confirm step. This is optional: the spec only requires confirmation for publish.

13. **History table.**
    - Columns: title, version label, sender, published at, withdrawn at, closed count (`AdminAnnouncement` has all of these).
    - `publishedBy.displayName` is `null` for a D86 sender (plan line 276). The UI needs a fallback label such as "Super admin" or "Former member". Settle the wording.
    - There are no closer names anywhere, so AC5 "no member names" is met by the DTO, but the sender is a name. The spec allows the sender.
    - Dates: reuse the existing date formatting helper (`history-format.ts` in `ui/points` is a candidate). The timestamps are microsecond ISO strings.
    - Paging: "Load more" with `nextCursor`, like points history.
    - Empty state, loading, error and retry states are needed.
    - The current item should be shown above the form or history as a dedicated card with "Withdraw". The same item also appears in history, so mark it or exclude it from the list to avoid a duplicate. The first history page always contains the current one, since it is the newest, if one exists.

### Recommendations (tied to acceptance criteria)

- **AC1 (Admin only):** Add the nav child with `minTier: "admin"` and copy the `canManage*` gate and forbidden view from Points. Add unit tests for both. Don't rely on the nav for security.
- **AC2 (limits and 422):** Run the shared validator on the client. Show per-field messages for `invalid_title`, `invalid_version_label` and `invalid_body`, and map those same codes if the server returns them. Counters are code-point based. Add `invalid_*` and `not_current` to `API_ERROR_CODES` and `api.ts` if SIM-179.1 doesn't (the typecheck will force the copy).
- **AC3 (double click):** Put a `busy` ref and a request-id ref in the form container and disable the Publish button while submitting. Reuse `nextRequestId` and `submitOutcome`. Unit-test id reuse after a network or 5xx failure and a fresh id after a 4xx or success. These match the ticket's test plan.
- **AC4 (withdraw):** Use the first history item with `current === true`. Map `not_current` to a dedicated copy string. Reload on 404 and 409.
- **AC5 (history):** Use `usePointsHistory` or a copy of it, and render the six columns. Responsive: a table on desktop, stacked rows at 320px.
- **AC6 (layers):** Keep `src/ui/announcements/*` free of `@/server` imports (`pnpm check:layers`). Import types only from `@/lib/announcements/types`.
- **Structure:** a pure `AnnouncementsView`, a container `AnnouncementsPage` (gate, then loaded), an `announcements-api.ts`, an `announcements-form.ts` (draft state, validation, counters, request id) and a `useAnnouncementHistory` hook. This mirrors the Points split and keeps unit tests light.
- **Tests (R5):** form validation and counters (emoji, NFC), the request id rules, the API client mapping (a fake fetcher), the nav tests listed in finding 4, a view test for the forbidden and ready states, and a banner body formatter test (list lines, links, no HTML).
- **Dependencies:** SIM-181 can be planned now. It can only be built, tested end to end and manually checked after SIM-179.1 merges. Unit tests with fake fetchers do not need it.

### Risks

- SIM-179.1 is unbuilt, so the route response shapes might shift. Pin them to `work/tickets/SIM-179/plan.md:154-162` and recheck at IMPLEMENT time.
- If SIM-180 and SIM-181 run in parallel and both create `src/ui/copy/announcements.ts` and the banner view, expect a merge conflict. Assign one owner for the shared banner view and the copy file. Keep SIM-181's own strings in a separate section or file to reduce overlap.
- The same-name landmark ("What's new" region) twice on the Admin page: the real shell banner (if the Admin has not closed it) and the preview. This is an accessibility defect unless the preview is labelled differently.
- The preview and the shell banner could drift if they render the body differently. Share one formatter.
- Showing history `closedCount` for the current item has no live update, so it is a stale snapshot until reload. Acceptable, but say so in the copy or add a refresh action.
- Publishing replaces the current announcement for everybody. The confirmation dialog is the only guard, so its copy must be the spec text and the default focus should be the Cancel button.
- `crypto.randomUUID()` needs a secure context. In development over plain HTTP on a non-localhost host it is undefined. Points already uses it (`GrantPointsDialog.tsx:112`), so the risk is accepted.

### Open questions

1. Who adds `invalid_title`, `invalid_version_label`, `invalid_body` and `not_current` to `API_ERROR_CODES` and `copy/api.ts`: SIM-179.1 (preferred) or SIM-181?
2. Which ticket creates the shared banner view and body formatter? Proposal: SIM-181 creates the pure view and formatter under `src/ui/announcements/` and `src/lib/`, and SIM-180 reuses them. Or the reverse, if SIM-180 is built first.
3. Should the request id be regenerated when the draft changes after an "unknown" outcome? Proposal: yes. The spec says replay returns the first result, which would silently publish the old text.
4. Should Withdraw have a confirmation dialog? The spec only requires one for publish. Proposal: yes, a light one, because a withdrawn announcement can never come back.
5. What fallback label for a sender whose `displayName` is `null` (D86 grant sender)? Suggest "Super admin" or "Unknown".
6. Where does the org name for the confirmation text come from in the session (`useSession()` fields)? I have not verified it. Check at PLAN.
7. Nav wording: the spec says "sixth" but Music makes it the seventh. Confirm the order is Theme, Music, Points, Announcements.
8. Should the preview use the real org theme and any season palette? The shared banner view should use the neutral `info` status tokens (spec line 1353), so it matches the real one automatically.

Relevant paths (absolute):
- /home/user/simap-wt181/work/tickets/SIM-181/ticket.md
- /home/user/simap-wt181/work/tickets/SIM-179/plan.md (lines 133-162, 276, 292)
- /home/user/simap-wt181/work/tickets/SIM-179.1/ticket.md
- /home/user/simap-wt181/work/tickets/SIM-180/ticket.md
- /home/user/simap-wt181/docs/spec-v1.md (SHL-05 at 1162-1173; NTF-02 at 1282-1383)
- /home/user/simap-wt181/src/lib/nav.ts
- /home/user/simap-wt181/src/lib/announcements/types.ts
- /home/user/simap-wt181/src/lib/validate/announcement.ts
- /home/user/simap-wt181/src/lib/api/error.ts
- /home/user/simap-wt181/src/ui/copy/api.ts
- /home/user/simap-wt181/src/ui/copy/configurations.ts
- /home/user/simap-wt181/src/ui/copy/shell.ts
- /home/user/simap-wt181/src/ui/configurations/ConfigurationsView.tsx
- /home/user/simap-wt181/src/ui/points/PointsSettingsPage.tsx
- /home/user/simap-wt181/src/ui/points/points-api.ts
- /home/user/simap-wt181/src/ui/points/request-id.ts
- /home/user/simap-wt181/src/ui/points/GrantPointsDialog.tsx
- /home/user/simap-wt181/src/ui/points/usePointsHistory.ts
- /home/user/simap-wt181/src/ui/music/DeleteDialog.tsx
- /home/user/simap-wt181/src/ui/EntityFormDialog.tsx
- /home/user/simap-wt181/src/app/(app)/configurations/points/page.tsx
