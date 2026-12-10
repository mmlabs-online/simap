# SIM-180: What's new banner in the shell and help-button entry

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-179.1 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-09 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/407 |

## Goal
Show the org's current announcement as a "What's new" banner on every signed-in page until the member closes it, and
let them read it again from the help button.

## Scope reference
- `docs/spec-v1.md` NTF-02 (*Member: see and close*, *Shell placement (SHL-01)*, *Accessibility*, *Not in NTF-02*),
  SHL-01, SYS-05 help button, SHL-04 OQ-105 refresh rule; D176.

## Scope
- Banner component in the shell (`src/ui/AppShell.tsx` area): label "What's new", sparkle icon, version chip, title,
  first two body lines, "Show more"/"Show less", close button; plain text rendering ("- " list lines, `https://` links,
  new tab, no referrer).
- Read current announcement on shell load / `GET /api/me` and on tab visibility (OQ-105 rule); close via SIM-179 API;
  sync close/publish/withdraw across tabs of the same browser.
- Help-button "What's new" entry opening the current announcement in a dialog ("Nothing new right now" when none).
- Copy in `src/ui/copy/announcements.ts`.

## Out of scope
- Admin page (SIM-181); realtime push; bell item; list of earlier announcements for members.

## Acceptance criteria
- [ ] With a current, unclosed announcement, the banner shows at the top of the content area on every signed-in page
      (above the room map on check-in, pushing it down; not on sign-in or org-picker screens) and survives reloads.
- [ ] Closing hides it at once in that tab and in other tabs of the same browser and is not shown again for that
      announcement; a newly published announcement shows again.
- [ ] "Show more" expands the full body in place and does not count as closing; text is rendered as plain text
      (no HTML injection), "- " lines as list items, `https://` URLs as links.
- [ ] The help-button "What's new" entry opens the current announcement at any time without changing close state.
- [ ] Accessibility per NTF-02: named region "What's new", title heading, `aria-expanded` on "Show more", close
      button named "Close What's new", keyboard reachable, Esc does not close, no auto-hide, contrast and reflow.
- [ ] UI imports no server code (`pnpm check:layers`).

## Technical notes
- Files: `src/ui/AppShell.tsx`, new `src/ui/shell/AnnouncementBanner.tsx`, help button component, `src/ui/copy/announcements.ts`.
- Cross-tab sync: BroadcastChannel or `storage` event; settle at PLAN.

## Test plan
- Unit: body formatting (list lines, links, no HTML), show/hide logic from current + close state.
- Manual: publish, open app, close, other tab, publish again, help-button entry, mobile width.

## Notes / answers from Ming
- Plan approved (2026-12-10, batch 2026-12-10-3); questions answered with the plan defaults.
- Merge approved (2026-12-10, batch 2026-12-10-3)

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 6, tokens ~473k (frontend-developer×1 opus 58k, ux-architect×1 opus 67k, planner×1 opus 117k, implementer×1 opus 93k, reviewer×1 opus 78k, security-ai-generated-code-auditor×1 opus 70k)
- Done: banner, provider + cross-tab sync, body formatter, help entry and dialog, shared exports for SIM-181; review PASS attempt 1, no security blockers. PR #407.
- In progress / next: merge rule after CI; then SIM-181.
- Gotchas: reviewer could not commit review.md (orchestrator committed it unchanged); browser-only checks listed for Ming.

