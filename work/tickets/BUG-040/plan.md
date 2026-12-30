Status: READY

# Plan — BUG-040: /dev/roommap returns 500: RoomMap needs an ApiFetchProvider

## Scope summary
From `ticket.md` (the scope reference for a bug):
- "**suspected**: `RoomMap` calls `useWornSheets`, which needs an `ApiFetchProvider`; `src/app/dev/roommap/RoomMapDemo.tsx` renders `RoomMap` without one. `/dev/roommap-lobby` wraps it in a stub provider that answers 404."
- "Fix the cause above; nothing else."

**Root cause: confirmed by reading the code** (not yet reproduced by a run).
- `src/app/dev/roommap/RoomMapDemo.tsx:14` renders `<RoomMap>` with no provider around it.
- `src/ui/roomlayout/RoomMap.tsx:356` calls `useWornSheets(office, refs)` unconditionally.
- `src/ui/roomlayout/useWornSheets.ts:14` calls `useWardrobeSheets()`, and `src/ui/roomlayout/useWardrobeSheets.ts:12` calls `useApiFetch()`.
- `src/ui/auth/api-fetch-context.tsx:16` throws `useApiFetch needs an ApiFetchProvider`. It throws during render, also on the server, even with no worn items, hence the 500.

**Other `/dev` pages that render `RoomMap`: none has the same gap.**

| Page / component | Provider |
|---|---|
| `roommap` (`RoomMapDemo.tsx`) | **missing (this ticket)** |
| `roommap-lobby` (`LobbyDemo.tsx:98`) | `noApi` |
| `pet-battle` (`PetBattleDemo.tsx:283`, `MapDemo.tsx:369`) | `noApi` / `demoSheet` |
| `tet-scene` (`BenchDemo.tsx:135`, `PictureDemo.tsx:225`, `StandDemo.tsx:207`) | `noApi` |
| `tug/map` (`TugMapDemo.tsx:481`) | `playApiFetch` / `noApi` |
| `xidach/map` (`XidachMapDemo.tsx:211`) | `noApi` |

`roommap-busy` does not render `RoomMap` (it composes the layers itself). No dev page renders it through `RoomMapSection`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "`/dev/roommap` renders in dev (wrapped in a stub `ApiFetchProvider`, as the lobby demo)." | `src/app/dev/roommap/RoomMapDemo.test.tsx` passes (and fails without the fix). One-off check in impl-log: `GET /dev/roommap` under `next dev` answers 200. Screenshot shows the drawn map. |
| 2 | "The page stays dev-only (NODE_ENV guard, demo marker); its guard tests pass." | `src/app/dev/roommap/page.test.tsx` passes unchanged. The new test asserts the demo marker. `page.tsx` is not in the diff. `pnpm build` passes. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/app/dev/roommap/RoomMapDemo.test.tsx` | New: server render of the demo | Regression test (write first) | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/app/dev/roommap/RoomMapDemo.tsx` | Import `ApiFetchProvider`; add a module-level `noApi` stub answering 404; wrap `<RoomMap>` | The fix | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/work/tickets/BUG-040/screenshots/roommap.png` | New screenshot | CLAUDE.md UI PR rule | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/work/tickets/BUG-040/impl-log.md` | Record the red/green test run and the `next dev` check | Loop bookkeeping | No |

Estimated size: about 30 changed lines of code (about 7 in the demo, about 20 in the test).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/app/dev/roommap/RoomMapDemo.test.tsx` › `server-renders without a signed-in provider` | AC1 (regression) and the marker part of AC2 |
| `src/app/dev/roommap/page.test.tsx` (existing, unchanged) | AC2 guard |

The new test is `renderToStaticMarkup(<RoomMapDemo />)` from `react-dom/server`, with **no `vi.mock`**, in particular none of `useWornSheets` (`src/ui/roomlayout/RoomMap.test.tsx:25` mocks it, which hides this error). Assert that the markup contains `data-demo-fixture="${DEMO_FIXTURE_MARKER}"` (from `./fixture`) and `roomlayoutCopy.loading` (from `@/ui/copy/roomlayout`; the atlas loads in an effect, so the server render shows loading). Before the fix it must throw `useApiFetch needs an ApiFetchProvider`.

It needs its own file: `page.test.tsx:10-13` mocks `./RoomMapDemo` for the whole file, so it cannot see this bug. The node environment in `vitest.config.ts` is enough; no jsdom.

## Approach
1. Write `RoomMapDemo.test.tsx`; run `pnpm test src/app/dev/roommap` and confirm it fails with the message above.
2. In `RoomMapDemo.tsx`, follow `LobbyDemo.tsx:6,26-27,98`:
   - `import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";`
   - `const noApi = () => Promise.resolve(new Response(null, { status: 404 }));` at module level (stable identity across renders), with a one-line comment.
   - Wrap `<RoomMap …/>` in `<ApiFetchProvider value={noApi}>`. Keep `"use client"`, `<main>` and `data-demo-fixture` as they are.
3. Run the tests again, then the Checks from `loop.config.md`.
4. One-off check: start `pnpm exec next dev -H 127.0.0.1 -p <free port>` in the background from the worktree (this skips the `pnpm dev` launcher and its dev token, which this page does not need). Run `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:<port>/dev/roommap`, expect `200`. Take the screenshot with Playwright once the map is drawn, then stop only that server. Do not commit any `next-env.d.ts` change made by `next dev`.

Rules: R1 holds (page code imports only ui and lib). R4: only the files above. R5: regression test included.

## Specialist input used
None (XS, Gate none, fast lane).

## Assumptions
- The `noApi` stub is repeated in this demo, as the other dev demos do; no shared helper is extracted.
- No open ticket is known to edit these files. Another batch runs in parallel, so use a port that is free.

## Blocking questions
None.

## Split proposal
None.
