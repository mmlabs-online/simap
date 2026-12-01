Status: READY

# Plan — SIM-086: Collapsible app nav sidebar (icons-only rail)

## Scope summary
From ticket.md (Scope): "A collapse / expand toggle in the desktop sidebar (`md` and up). Collapsed: a narrow rail with each entry's icon, count badge and active indicator; the logo shrinks to the mark or hides; the entry label is available as a tooltip on hover and keyboard focus, and stays the accessible name. Default when the device has no stored choice: collapsed below 1280 px viewport width, expanded at 1280 px and wider. Once the member toggles, the stored choice (browser storage, like the theme) wins at every width. Spec: add SHL-03 per D95."

Scope sources: `docs/spec-v1.md` §6 SHL-01 (lines 691-700) and SHL-02 (702-703, "the choice is kept on the device"); decision D95 in `work/decisions.md` (line 102). Out of scope (ticket): mobile bottom bar, check-in Chat/Online panel (SIM-085), server/per-account storage, auto-collapse per page.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Desktop toggle with accessible name "Collapse menu" / "Expand menu" and `aria-expanded`; mouse or keyboard switches expanded and rail | `AppShellView.test.tsx › sidebar toggle`: button by name, `aria-expanded` flips on click and on Enter/Space (button element); local run at 1440 px |
| 2 | In the rail every visible entry keeps icon, badge, active indicator; label is a tooltip on hover and focus and stays the accessible name (incl. badge sr text) | `AppShellView.test.tsx › rail keeps entries`: link accessible name still `Label` + badge sr text, `nav-indicator` and badge present; tooltip element exists with the label and is shown by CSS `group-hover` / `group-focus-visible`; local run: hover and Tab |
| 3 | No stored choice: collapsed below 1280 px, expanded at 1280 px or wider | `sidebar.test.ts › defaultCollapsed` (1279 true, 1280 false); local run at 1024 px and 1440 px with cleared storage (CSS media query path, no `data-nav` attribute) |
| 4 | Choice kept on device, wins on reload at any width; storage failure falls back to width default without errors | `sidebar.test.ts › parse/read/write` (invalid, null, throwing storage); `SIDEBAR_INIT_SCRIPT` test with fake localStorage (stored value sets `data-nav`, throwing storage sets nothing and does not throw); local run: toggle at 1024, reload, then 1440 |
| 5 | First paint correct (no flash); mobile bottom bar unchanged | Init script in `<head>` sets `data-nav` before paint, and the no-choice default is pure CSS; test asserts script is in layout (grep) and that nav class list for the bottom bar is unchanged (existing `AppShellView.test.tsx` cases still pass); local run: hard reload, no flash; 600 px shows bottom bar with no toggle |
| 6 | Copy in `src/ui/copy/` (D36); spec SHL-03 added | grep: no literal strings in the new component; `docs/spec-v1.md` has SHL-03 |

## Ming verification after merge
Look at a real 1024 px laptop and a wide monitor: default state, toggle, reload; one private/incognito window. (Optional; the reviewer covers it in a local run.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sidebar.ts` | New pure helper: `SIDEBAR_STORAGE_KEY = "simap.sidebar"`, `parseSidebar(value)` -> `"collapsed" \| "expanded" \| null`, `defaultCollapsed(width)` (threshold 1280), `resolveSidebar(stored, width)`, `readStoredSidebar` / `writeStoredSidebar` (try/catch), `SIDEBAR_INIT_SCRIPT` | Pure logic first; mirrors `src/lib/theme.ts` | No |
| `src/lib/sidebar.test.ts` | New unit tests | R5 | No |
| `src/ui/SidebarToggle.tsx` | New client component (like `ThemeToggle.tsx`): reads `data-nav` or, if absent, `matchMedia("(min-width:1280px)")` in an effect; click sets `document.documentElement.dataset.nav`, writes storage, sets state; `aria-expanded`, label from copy, `md:` only | Toggle needs state; keeps `AppShellView` presentational | No |
| `src/ui/AppShellView.tsx` | Render `SidebarToggle` in the `md` sidebar; entry label span, logo and padding switch by CSS variant on `<html data-nav>`; add tooltip span (`role="tooltip"` or `aria-hidden`, label text) shown on `group-hover` / `group-focus-visible`; keep `aria-label`-equivalent name via the existing visible label (use `sr-only` in rail, not `display:none`) and the badge sr text | Core change; lines 62-117 | No |
| `src/ui/AppShell.tsx` | Likely no change (state is DOM-attribute based); touch only if the toggle needs wiring | Ticket lists it; record in impl-log if untouched | No |
| `src/ui/copy/shell.ts` | Add `sidebar: { collapse: "Collapse menu", expand: "Expand menu" }` | D36 | No |
| `src/app/layout.tsx` | Add second inline script `SIDEBAR_INIT_SCRIPT` (same nonce, `suppressHydrationWarning`) next to the theme script | No-flash first paint | No |
| `src/styles/tokens.css` | Add `--size-sidebar-rail` next to `--size-sidebar` (line 109) | Rail width token | No |
| `src/app/globals.css` | `@theme inline`: `--spacing-sidebar-rail: var(--size-sidebar-rail)`; `@custom-variant` for rail state (`html[data-nav=collapsed]`, or no `data-nav` and `max-width:1279px`); width transition inside the existing `prefers-reduced-motion` block (line 203) off | Variant and motion | No |
| `src/lib/color/tokens.test.ts` | Add `--size-sidebar-rail` to the required token list (line 72) and `--spacing-sidebar-rail` to the expected inline list (lines 330-336) | Existing guard tests fail otherwise | No |
| `src/ui/AppShellView.test.tsx` | Add toggle, rail and mobile cases | R5 | No |
| `docs/spec-v1.md` | Add SHL-03 after SHL-02 (line 703): collapsible nav sidebar, default by width, choice per device; add a changelog row | D95 | No |

None of these match a High path.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sidebar.test.ts › parseSidebar` | "collapsed"/"expanded" accepted; null, "", garbage rejected |
| `src/lib/sidebar.test.ts › defaultCollapsed` | 1279 -> true, 1280 -> false, 0 and very wide |
| `src/lib/sidebar.test.ts › resolveSidebar` | stored wins at any width, null falls back to default |
| `src/lib/sidebar.test.ts › read/write storage` | throwing `getItem` / `setItem` do not throw; reads null |
| `src/lib/sidebar.test.ts › SIDEBAR_INIT_SCRIPT` | runs via `new Function` like `theme.test.ts`: sets `data-nav` from valid stored value, leaves it unset for none/invalid/throwing storage |
| `src/ui/AppShellView.test.tsx › sidebar toggle` | name, `aria-expanded`, click flips, storage written, `data-nav` set |
| `src/ui/AppShellView.test.tsx › rail entries` | accessible names incl. badge sr text, indicator, badge, tooltip text per entry |
| `src/ui/AppShellView.test.tsx › signed out / mobile` | no toggle when no session; bottom-bar markup unchanged |
| `src/lib/color/tokens.test.ts` (updated) | new token present, inline list matches |

## Approach
1. Write `src/lib/sidebar.ts` and tests first (pure; `src/lib` rule R1 ok, no server imports).
2. State model: `<html data-nav="collapsed|expanded">` is set only when a choice is stored (init script) or made (toggle). No attribute means the width default, done in CSS with `@media (max-width: 1279px)` (token `--breakpoint-xl` = 1280 px), so the first paint needs no JS for the default.
3. Add token, `@theme inline` entry, rail variant, reduced-motion handling. Keep tokens guard tests green.
4. Update `AppShellView`: in the rail the label becomes visually hidden (still in the accessibility tree), the entry centres, badge and indicator keep their positions, logo hides or shrinks, tooltip appears on hover and keyboard focus. Mobile classes untouched (all new behaviour under `md:`).
5. `SidebarToggle`: initial `aria-expanded` is computed in an effect from the attribute or `matchMedia`; before the effect it renders a stable value to avoid a hydration mismatch (as `ThemeToggle` does with `null`). Update on `matchMedia` change while no choice is stored.
6. Copy, layout script, spec SHL-03 plus changelog row.
7. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. R3/R6/R7 not touched.

## Specialist input used
None (fast lane).

## Assumptions
- localStorage key `simap.sidebar` (value `collapsed` or `expanded`), mirroring `simap.theme`.
- The nav's `Link` keeps its visible label text in the rail as `sr-only` so the accessible name is unchanged; the tooltip is decorative (`aria-hidden`) to avoid doubling the name.
- Hotspots: `src/ui/AppShellView.tsx`, `src/app/layout.tsx`, `src/ui/copy/shell.ts` and `docs/spec-v1.md` are shared files; other open tickets (e.g. SIM-085) may touch them, so expect a rebase. I did not check the board for open tickets beyond that.
- Estimated diff about 250-350 lines including tests; within one cycle.
- D95 exists in `work/decisions.md` (line 102); I relied on the ticket's summary of it.

## Blocking questions
None

## Split proposal
None
