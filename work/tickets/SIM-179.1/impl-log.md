## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `src/app/api/announcements/route.ts` | new POST publish, GET history (admin) |
| `src/app/api/announcements/[id]/withdraw/route.ts` | new POST withdraw (admin) |
| `src/app/api/announcements/[id]/close/route.ts` | new POST close (user), 204 |
| `src/app/api/announcements/announcements-routes.test.ts` | R5 route tests |
| `src/app/api/me/route.ts` | `readAnnouncement` + `extras`; `announcement` field on GET (both branches) and PATCH |
| `src/app/api/me/route.test.ts` | mock service, `announcement: null` in full-body expectations, new block |
| `src/lib/validate/announcement.ts` | refuse `\p{Cf}` except ZWJ and tag characters |
| `src/lib/validate/announcement.test.ts` | Cf refusal and ZWJ/tag acceptance tests |
| `src/lib/api/error.ts` | four new codes (`apiError` needs them) |
| `src/ui/copy/api.ts` | English copy for the four codes (`satisfies Record<ApiErrorCode, string>`) |

### Tests added / changed
- `announcements-routes.test.ts`: withAuth mark; 403 for User/Manager; Admin and D86 pass; publish 400/422/201/200/409/503; history defaults, bounds, unchanged page; withdraw 404/409/200 and call args; close 204 for four tiers (sub from token), 404 cases.
- `me/route.test.ts` › "announcement field (NTF-02)": member GET, D86 GET, PATCH, failure (field absent, one log line), refusal never reads, exact keys.
- `announcement.test.ts`: format characters refused; ZWJ family and England tag flag kept; 80 / 81 code points with ZWJ sequence.

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; "check-layers: 2033 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Test Files 793 passed | 1 skipped (794); Tests 8100 passed | 7 skipped (8107)"
- build: exit 0; routes `/api/announcements`, `/api/announcements/[id]/close`, `/api/announcements/[id]/withdraw` listed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-180 must treat an absent `announcement` key as "unknown", per the plan's API contract.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` (about 130 product lines, the rest tests).
