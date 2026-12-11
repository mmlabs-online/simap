Status: READY

# Plan — SIM-200: Cookie rules entry points

## Scope summary
Ticket scope (`work/tickets/SIM-200/ticket.md`):
- "One shared shortcut-card pair: **Monthly ranking** (pixel trophy, "Top 10 this month") and **Cookie rules** (cookie sprite, "How to earn and spend"); whole card is the link, at least 64 px tall, keyboard focus ring, two columns on wide screens, stacked on a phone."
- "Use it under the cookie card in My Portal → Cookies and under the Missions page heading, replacing the "Monthly ranking" text link (`RankingLink`) on both pages."
- "A small pixel trophy sprite (16×16, shown at 2×) in the cookie style."
- "Both cards hidden while points are off. Copy in `src/ui/copy/`."
- "The Missions nav item stays highlighted on `/missions/rules` and `/missions/ranking` (check; fix if not)."
- Out of scope: header cookie balance (keeps linking to My Portal → Cookies, D188); the rules and ranking pages.
- Design: `docs/art/mockups/cookie-entry-points.html` (`.sc` grid 1fr 1fr gap 10px, stacked on phone; `.scard` min-height 64px, cream bg, 12px radius, 40px icon tile with 32px icon, bold title + small subtitle, chevron; focus ring 2px primary, offset 2px).

Findings from the code:
- Nav highlight already works: `src/lib/nav.ts:147-150` `isActive` is `pathname === href || pathname.startsWith(href + "/")`, and the Missions item has `href: "/missions"` (`nav.ts:92`). No fix needed, only a regression test.
- Header chip: ticket says keep as is; plan changes nothing there, only adds a guard test.
- Off state: the Cookies tab exists only when the gate is on (`portalTabsFor`, `src/ui/portal/portal-state.ts:16`), and `MissionsView` returns early for `gate` off/unknown (`MissionsView.tsx:25-45`). So placing the pair only in the ready branches meets "hidden while off", same as `RankingLink` today.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Both pages show the two cards (ranking → `/missions/ranking`, rules → `/missions/rules`) while on, none while off; old text link gone | `pnpm test`: `PointsTabView.test.tsx › shows the two shortcut cards, no bare text link`; `MissionsView.test.tsx › shortcut cards when on; none when off or unknown`. `grep -r RankingLink src` returns nothing. |
| 2 | Whole-card links, >= 64 px tall, keyboard-operable with visible focus ring, labelled; two columns wide, stacked at 390 px | `ShortcutCards.test.tsx › cards are anchors with min-h-16, focus-visible outline, grid-cols-1 sm:grid-cols-2`; each anchor's accessible text is title + subtitle (icons `alt=""`/aria-hidden). Visual at 390 px and desktop in `pnpm dev` (reviewer may skip; Ming list below). |
| 3 | Header cookie balance still links to My Portal → Cookies | `AppShellView.test.tsx › cookie chip links to the portal cookies tab` (assert existing href; add only if no such test exists, check near line 690). No source change. |
| 4 | Missions nav item highlighted on `/missions/rules` and `/missions/ranking` | `src/lib/nav.test.ts › missions is active on /missions/rules and /missions/ranking` using `isActive`; plus an `AppShellView.test.tsx` render with `pathname` = each path asserting the missions link has `aria-current="page"` (pattern at `AppShellView.test.tsx:473-510`). |
| 5 | Trophy sprite is 16x16, palette-only colours, 1 px outline, committed PNG matches generator | `scripts/sprites/cookie.test.ts › trophy ...` (see Tests). |

## Ming verification after merge
- Look at both pages at 390 px and on desktop in the deployed app: cards read well, focus ring visible with Tab, trophy looks consistent with the cookie.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/points/ShortcutCards.tsx` | New. `CookieShortcutCards()` renders `<nav aria-label>` with grid `grid-cols-1 sm:grid-cols-2 gap-2.5`, two `next/link` anchors (`min-h-16`, cream card, icon tile, title, subtitle, chevron, `focus-visible:outline-2 outline-offset-2`). Exports `RANKING_PATH`, `RULES_PATH` (moved from RankingLink; no other importer, verified by grep). Trophy via a small `TrophyIcon` like `CookieIcon`, rules card via `CookieIcon size={2}`. | Scope: shared pair | no |
| `src/ui/points/RankingLink.tsx` | Delete | Replaced by the pair | no |
| `src/ui/TrophyIcon.tsx` | New, copy of `CookieIcon.tsx` pattern (`/sprites/trophy.png`, size 1\|2, decorative, pixelated) | Trophy sprite | no |
| `src/ui/points/PointsTabView.tsx` | Replace `<RankingLink />` (line 46) with `<CookieShortcutCards />`; update import (line 9). Position stays after `crossOrg`, i.e. under the cookie card. | Scope | no |
| `src/ui/missions/MissionsView.tsx` | Replace `<RankingLink />` (line 58) and import (line 5). Keep position right under heading/not-evaluated line, before the super-admin note. | Scope | no |
| `src/ui/copy/ranking.ts` | Remove `link` (line 6) if unused afterwards; keep `title`. Add `shortcuts` block to a copy file (below). | Copy in `src/ui/copy/` | no |
| `src/ui/copy/points.ts` (or new `src/ui/copy/shortcuts.ts`, implementer's choice; new file preferred to avoid a hotspot) | `shortcuts: { label: "Cookie shortcuts", ranking: {title: "Monthly ranking", hint: "Top 10 this month"}, rules: {title: "Cookie rules", hint: "How to earn and spend"} }` | D36 copy rule; `no-literals.test.ts` forbids literals in components | no |
| `scripts/sprites/cookie.mjs` | Add exported `TROPHY_ROWS`, `TROPHY_LEGEND`, `buildTrophy()`; `main()` also writes `public/sprites/trophy.png` (and a trophy row in the preview sheet is optional, skip to keep preview size test valid). | Smallest approach: same generator, helpers (`create`, `fillRect`, `encodePng`) already there; no new pnpm script, no new file in `package.json` | no |
| `public/sprites/trophy.png` | New, generated by `pnpm sprites:cookie` (do not hand-edit) | Trophy sprite | no |
| `docs/art/style-guide.md` | One sentence under "Cookie icon (SIM-189)" (line ~394-399): trophy sprite, same generator, palette used | Keep guide in sync | no |
| `CLAUDE.md` | Optional: change "cookie writes `public/sprites/cookie.png`" to "cookie writes cookie.png and trophy.png" | Docs sync | no |
| Tests (see below) | New/updated | R5 | no |

No High path is touched.

## Data model / migration
None.

## API contract
None. UI only.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/points/ShortcutCards.test.tsx › renders two anchors with hrefs /missions/ranking and /missions/rules` | hrefs, labels "Monthly ranking"/"Top 10 this month", "Cookie rules"/"How to earn and spend" (renderToStaticMarkup) |
| `... › cards are whole-card links with size and focus classes` | `min-h-16`, `focus-visible:outline`, `grid-cols-1`, `sm:grid-cols-2`; nav has aria-label; images `aria-hidden`, `alt=""`; sprite srcs `/sprites/trophy.png` and `/sprites/cookie.png` |
| `src/ui/points/PointsTabView.test.tsx › shows the two shortcut cards` (replace "links to the ranking", line 69) | both hrefs present; no standalone old link |
| `src/ui/missions/MissionsView.test.tsx › shortcut cards when on; none when off or unknown` (replace lines 65-68) | both hrefs on; neither in off/unknown (`/missions/ranking` and `/missions/rules` absent) |
| `src/lib/nav.test.ts › missions active on /missions/rules and /missions/ranking` | `isActive` for the missions item on both sub-routes, and not on `/mission` |
| `src/ui/AppShellView.test.tsx › missions item has aria-current on /missions/rules and /missions/ranking` | nav highlight end to end in the shell; reuse existing helpers |
| `src/ui/AppShellView.test.tsx › header cookie chip still links to portal cookies tab` | only if not already covered near line 690 (check href used today and assert it) |
| `scripts/sprites/cookie.test.ts › trophy sprite` (new describe) | 16x16; only allowed palette colours (outline `#2a3140` plus colours from style-guide §3, e.g. gold `#d4b46a`/`#e3cc8f` from Gold 2027 and shade `#a5805c`); 1 px outline on silhouette (same edge check as cookie); deterministic; committed `public/sprites/trophy.png` equals `encodePng(buildTrophy())` |
| `src/ui/copy/no-literals.test.ts` (existing) | must stay green: no literals in the new component |

## Approach
1. Trophy: in `scripts/sprites/cookie.mjs` add `TROPHY_ROWS` (16 rows: cup bowl rows 2-8 with two handles at the sides, light top-left highlight, shade bottom-right, stem 2 px, base plate rows 12-13, 1 px outline `O`, transparent elsewhere), legend only from §3 colours; `buildTrophy()`; write `public/sprites/trophy.png` in `main()`. Run `pnpm sprites:cookie`, commit the PNG. Cookie output must stay byte-identical (existing test).
2. Add `TrophyIcon.tsx` (mirror `CookieIcon.tsx`), copy file, `ShortcutCards.tsx` following the mockup classes using existing Tailwind tokens (`text-label`, `text-caption`, `text-text-primary`, `text-text-secondary`, `min-h-16`; reuse `min-h-control` style focus outline from the old link). Icon tile at size 2 (32 px) inside a 40 px white tile.
3. Swap into `PointsTabView` and `MissionsView`; delete `RankingLink.tsx`; move path constants; grep for leftovers (`rankingCopy.link`).
4. Write/update tests, then run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
Rules: R1 holds (UI imports `next/link`, `../copy`, `../` only); R3/R6/R7 not affected (no server, no data); R4: header chip and nav code untouched.

## Specialist input used
None (fast lane).

## Assumptions
- "Hidden while points are off" is met by placement in the on-only branches (Cookies tab absent when off; `MissionsView` early returns), as with today's link; no new `gate` prop.
- Nav highlight needs no change (`isActive` prefix match); tests lock it in. If the shell test shows the item is not highlighted, fix in `src/lib/nav.ts` only.
- Trophy palette: gold tones from §3 (Gold 2027 floor pair) plus existing outline/shade; the mockup's inline SVG colours (`#d8a24a` etc.) are only a sketch and are not in §3, so they are not used. If no suitable §3 colour exists, record the choice in impl-log and the style guide line.
- Hotspots: `PointsTabView.tsx` and `MissionsView.tsx` are small edits; no other open ticket known to touch them (SIM-199/SIM-201 are done and only touched their own pages). `docs/art/style-guide.md` and `CLAUDE.md` one-line edits may need a rebase.
- Size: roughly 250 changed lines including the sprite rows and tests; under one cycle.

## Blocking questions
None

## Split proposal
None
