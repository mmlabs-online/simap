Status: READY

# Plan — BUG-013: /checkin on desktop scrolls the whole page (chat's sr-only spans stretch `main`)

Fast lane: no consult (Size S, Gate none).

## Scope summary
From ticket.md `## Scope`:
- "Main fix: make the chat scroller (or its `<ol>`) the containing block (`relative`) so the sr-only spans stay inside it."
- "At `lg` on `/checkin`: no page-level scroll ... `h-full min-h-0` through layout → grid → section → chat / map."
- "Audit other long lists that contain `sr-only` children inside an unpositioned scroller (same bug elsewhere); fix the ones found or list them as follow-ups."
- Out of scope: "Behaviour below `lg`. Any other change to the chat, map or shell."

Root cause confirmed by code read: `src/ui/checkin/RoomChat.tsx:137` (`sr-only` = `position:absolute` span per continuation message; also :110, :164) sits inside the scroller at `RoomChat.tsx:259-265`, which has no `position`. The containing block therefore becomes `main` (`src/ui/AppShellView.tsx:216-220`, `relative overflow-auto`), and the spans at their static positions extend `main`'s scrollable overflow (scrollHeight 3975 vs clientHeight 1142).

Already in place (no change needed, verified by reading): the layout is already locked to the viewport at `lg`. `CheckinView.tsx:91` has `lg:h-full lg:min-h-0` and grid rows `auto minmax(0,1fr) auto`. The map column is `lg:min-h-0` (`:95`) and the section is `lg:min-h-0` (`:109`). `RoomChat.tsx:253` is `min-h-0 flex-1 flex-col` and the scroller has `lg:flex-1 lg:max-h-none` (`:265`). `CheckinSidePanel.tsx:33` has `lg:overflow-hidden` on the Card and `:69` has `lg:overflow-auto` on the Online list. Once the absolute spans stay inside the scroller, `main` has no extra overflow and `.page-content` (exactly the `main` height) fits. So the fix is a containing-block fix, not a layout rewrite. `AppShellView.tsx` is NOT changed, so other pages keep scrolling as before.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after | `src/ui/checkin/RoomChat.test.tsx › message scroller is a positioned containing block (BUG-013)`; run `pnpm test` and confirm it fails with the `relative` class removed (record in impl-log). Plus the one-off Playwright check in impl-log. |
| 2 | At 1366×768, 1440×900, 1920×1080, `#main.scrollHeight === #main.clientHeight` on `/checkin` with a long chat; no scrollbar on window or `main` | One-off Playwright script (see Approach step 4); numbers per viewport, before and after the fix, pasted in impl-log. |
| 3 | Wheel inside chat scrolls only messages; inside map only the map | Playwright: `mouse.wheel` over the chat region changes chat `scrollTop` and leaves `#main.scrollTop === 0`; wheel over the map leaves `#main.scrollTop === 0` (the map's pan/zoom behaviour is unchanged). Recorded in impl-log. |
| 4 | "Check out" and composer always in the viewport; no empty space under the map | Playwright: bounding boxes of the composer Send button and the check-out button have `bottom <= innerHeight`; map container bottom equals the `#main` bottom. |
| 5 | Other pages sharing the shell still scroll normally | `AppShellView.tsx` untouched (`git diff --stat`); `AppShellView.test.tsx` still green; Playwright spot check that `main` of one long non-check-in page (e.g. `/devices` with seed data) still has scrollHeight > clientHeight, or note if seed data is too short. |
| 6 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- Open `/checkin` on a real desktop browser in production for a room with a long chat history; confirm no page-level scrollbar and no empty area under Chat or Map.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/RoomChat.tsx` (line 265) | Add `relative` to the message scroller class | Makes the scroller the containing block of the sr-only spans (the main fix) | No |
| `src/ui/checkin/CheckinSidePanel.tsx` (line 69) | Add `relative` to the Online list scroller (`lg:overflow-auto`) if it holds sr-only children (the unread sr span is rendered in this panel, see `CheckinSidePanel.test.tsx:59`; confirm the span's actual parent first and skip if it sits outside the scroller) | Ticket audit item: same bug in the other scroller of this page | No |
| `src/ui/checkin/RoomChat.test.tsx` | New regression test | Bug rule 9, first test | No |
| `work/tickets/BUG-013/impl-log.md` | Playwright results (not product code; the implementer's usual log) | Acceptance 2-5 | No |

No other files. A one-off Playwright script goes in the scratchpad or `.cache/`, not the repo.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/checkin/RoomChat.test.tsx › message scroller is a positioned containing block (BUG-013)` (FIRST; must fail before the fix) | Render `RoomChat` (use the existing render helper and fixtures there, with at least two consecutive messages by one author so a continuation row emits `<span class="sr-only">`). Extract the `role="region"` scroller's class via regex; assert it contains `overflow-y-auto` and the token `relative`. Also assert that the sr-only continuation span is inside that region element. |
| `src/ui/checkin/CheckinSidePanel.test.tsx › Online list scroller is positioned` (only if the audit confirms sr-only children inside it) | Same class assertion for the Online list scroller. |
| One-off Playwright script (recorded in impl-log, not committed) | Items 2-5 above: `#main` scrollHeight vs clientHeight at 1366×768, 1440×900, 1920×1080, with a long chat (seed 100+ messages via `pnpm seed:dev` or intercept the chat API route with `page.route` returning many messages; or a static harness page rendering the check-in layout classes). Run it once on the unfixed code (expect scrollHeight > clientHeight) and once after. |

## Approach
1. Write the regression test first, run `pnpm test` and see it fail.
2. Add `relative` to the scroller class in `RoomChat.tsx:265`. Do not touch `AppShellView.tsx`.
3. Audit sr-only inside scrollers (grep done: `src/ui/**` has sr-only in many places). Candidates inside overflow containers: `CheckinSidePanel` Online list (check), `NotificationBellView.tsx:70` (inside the popover list, check whether its panel is positioned `absolute/relative`; if it is not and it scrolls inside `main`, add `relative`, otherwise list as follow-up), `DeviceTable`, `MyDevicesTable`, `MembersView.tsx:219` (tables sit in normal flow under `main`, which is already the containing block and the correct scroller, so no bug). Fix only the ones inside a nested, unpositioned scroller on a page that is height-locked; list the rest in impl-log follow-ups (rule R4).
4. Playwright check (Chromium preinstalled): run `pnpm dev`, sign in via dev token (`pnpm dev:token`) with `pnpm seed:dev` data, or use a static harness page with the check-in layout classes if sign-in is too heavy. For each of the three viewports: `page.setViewportSize`, open `/checkin`, ensure the chat is long (load older, or route-mock), read `#main` scrollHeight/clientHeight, wheel over chat and map and read `scrollTop`, read bounding boxes of composer and check-out button. Record the table before and after in impl-log.
5. Run all Checks from `loop.config.md`.

Rules: R1 holds (UI-only changes, no imports added). R4: nothing beyond the files above.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Adding `relative` is sufficient for criterion 2 because the layout already pins `.page-content` to the `main` height (Ming's own measurement: `.page-content` is exactly 1142 px). If the Playwright run still shows `main` overflow after the fix, the implementer inspects which element overflows and records it before widening the change; a route-scoped `main` change (not in the shared shell for other pages) would then need a note in impl-log and a plan update.
- `relative` on the scroller does not change layout (no offsets); it clips nothing extra since `overflow-y-auto` already clips absolute children.
- Hotspots: `RoomChat.tsx`, `CheckinSidePanel.tsx` may be touched by other open check-in tickets; the orchestrator should expect a possible trivial rebase. No High paths touched, so no plan-approval gate from path; the policy `high-paths+P1` applies because this is P1: the orchestrator treats the gate per its policy.

## Blocking questions
None.

## Split proposal
None. Expected diff is well under 100 lines.
