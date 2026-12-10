## Attempt 1 — 2026-12-10

Step 0: confirmed SIM-179.1 routes and SIM-180 exports as the plan names them (`AnnouncementBannerView` with `region` and optional `onClose`, `announcementsCopy.banner/help`, `useAnnouncements().announceChanged`, `\p{Cf}` validator, the four error codes and copy). No name differed.

### Files touched
| File | Required because |
|---|---|
| `src/lib/nav.ts`, `src/lib/nav.test.ts` | Announcements sub-entry (seventh child, after Points), path const |
| `src/ui/copy/shell.ts`, `src/ui/copy/configurations.ts` | `satisfies Record<NavId / ConfigChildId>` |
| `src/ui/NavGroup.test.tsx`, `src/ui/AppShellView.test.tsx`, `src/ui/configurations/ConfigurationsView.test.tsx` | hardcoded child lists (ConfigurationsView test also escapes the apostrophe in the description, as SSR HTML does) |
| `src/ui/copy/announcements.ts` | added the `admin` key only |
| `src/ui/announcements/announcement-form.ts`, `announcements-state.ts`, `announcements-api.ts` | pure form/state/api modules |
| `src/ui/announcements/AnnouncementsView.tsx`, `AnnouncementDialogs.tsx`, `AnnouncementsPage.tsx` | view, confirm dialogs, container |
| `src/ui/index.ts`, `src/app/(app)/configurations/announcements/page.tsx` | route and export |
| tests: `announcement-form`, `announcements-state`, `announcements-api`, `AnnouncementsView`, `AnnouncementDialogs`, `AnnouncementsPage` | R5 |

### Tests added / changed
- New: the six test files above, covering the plan's test table (limits, 422 mapping, request-id reuse, state helpers, api paths/codes, view states, dialogs, admin gate).
- Updated: `nav.test.ts` (5 lists), `NavGroup.test.tsx`, `AppShellView.test.tsx`, `ConfigurationsView.test.tsx`.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: next typegen + tsc OK; check:layers: 2061 files, no violations.
- test: Test Files 805 passed | 1 skipped; Tests 8197 passed | 7 skipped.
- build: succeeded.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Spec SHL-05 says Announcements is the "sixth" child and "four sub-entries"; it is the seventh (Music holds a slot). Spec wording not edited (R4).
- The preview's title is an `h2` under the page's `h2` "Preview" (accepted in plan A2).
- Default focus on Cancel in the publish confirm needs a Cancel ref on `EntityFormDialog` (not done).
- `usePointsHistory` / `formatAuditTime` are imported across feature folders; moving them to a shared place is a follow-up.
- Manual check not run (no browser): double-click Confirm, second-tab banner, stale-tab withdraw.

### Scope self-check
- Could the diff be smaller? No; each file is in the plan.
- Diff size: see `git diff --stat main` (about 1,000 lines incl. tests).
