# Implementation log — SIM-180

## Attempt 1 — 2026-12-10

SIM-179.1 is merged on this branch: `/api/me` returns `announcement` (object, `null`, or key absent) and
`POST /api/announcements/[id]/close` exists. `MemberAnnouncement` already lives in `src/lib/announcements/types.ts`; it is
reused, not redefined. Plan assumptions hold.

### Files touched
| File | Required because |
|---|---|
| `src/lib/announcements/format-body.ts` (+test) | shared formatter (AC3); exports as promised to SIM-181 |
| `src/lib/announcements/member-state.ts` (+test) | show/hide logic and the three-state field (AC1, AC2) |
| `src/lib/identity/flow.ts` (+test), `dev-flow.ts`, `src/lib/session.ts` | carry `announcement` from the gate's `/api/me` read |
| `src/ui/auth/AuthGate.tsx`, `DevGate.tsx` | one-line spread into the session |
| `src/ui/announcements/announcement-channel.ts` (+test) | cross-tab BroadcastChannel (AC2) |
| `src/ui/announcements/announcement-sync.ts` (+test) | visibility re-read (OQ-105) and channel handling |
| `src/ui/announcements/AnnouncementsProvider.tsx` | state, close, dialog, `announceChanged()` for SIM-181 |
| `src/ui/announcements/AnnouncementBody.tsx` | shared body renderer |
| `src/ui/announcements/WhatsNewDialog.tsx` (+test) | help entry dialog (AC4) |
| `src/ui/shell/AnnouncementBanner.tsx` (+test) | `AnnouncementBannerView` and `AnnouncementBanner` (AC1, 3, 5) |
| `src/ui/copy/announcements.ts` | D36 copy (`banner`, `help`) |
| `src/ui/AppShellView.tsx` (+test), `AppShell.tsx` | banner slot, `onWhatsNew`, provider mount, `main` flex-col |
| `src/ui/HelpFab.tsx` (+test) | "What's new" entry |
| `src/ui/checkin/CheckinView.tsx` | `lg:h-full` to `lg:flex-1` so the map sits below the banner |

### Tests added / changed
- format-body.test.ts, member-state.test.ts, announcement-channel.test.ts, announcement-sync.test.ts,
  AnnouncementBanner.test.tsx, WhatsNewDialog.test.tsx: new.
- flow.test.ts, HelpFab.test.tsx, AppShellView.test.tsx: new cases.
- CheckinView.test.tsx: one regex changed from `lg:h-full` to `lg:flex-1` (see Out-of-plan).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: types generated; `check-layers: 2048 files, no violations`.
- test: `Test Files 799 passed | 1 skipped (800)`, `Tests 8141 passed | 7 skipped (8148)`.
- build: succeeded (exit 0).

### Out-of-plan files
- `src/ui/checkin/CheckinView.test.tsx`: asserted `lg:h-full`; it must follow the planned CheckinView class change.

### Follow-ups (noticed, not done)
- Cross-tab behaviour, line-clamp rendering, contrast and 320 px reflow need Ming's browser check (plan, Ming verification).
- Plan adjustments: version chip uses `px-2` (token check rejects `px-1.5`); the focus return avoids a generic
  `querySelector<T>` call, which the no-literals test flags.

### Scope self-check
- Could the diff be smaller? No; the pieces are the plan's list.
- Diff size: see `git diff --stat main`.
