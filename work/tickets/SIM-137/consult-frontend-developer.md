## Findings

**Cascade (christmas.css)**
- `tokens.css:11` uses `@theme static`, which Tailwind emits into `@layer theme`. The dark block `[data-theme="dark"]` (`tokens.css:134`) is unlayered, specificity (0,1,0). Utilities read `var(--color-x)` (only `@theme inline` at `globals.css:39-47` inlines, and it holds none of the 7 tokens). So an unlayered season rule overrides the tokens at runtime.
- Cascade trap: `<html data-season data-theme="dark">` is one element. A light season block `[data-season="christmas"]` (0,1,0) ties with `[data-theme="dark"]` (0,1,0), and the later source wins. If christmas.css is imported after tokens.css, the light season values override the dark base values. So the season file needs an explicit dark block, and it needs a higher specificity:
  - `[data-season="christmas"] { …7 light values… }`
  - `[data-season="christmas"][data-theme="dark"] { …7 dark values… }` (0,2,0), which beats both base blocks and the light season block.
- Import order in `globals.css`: add `@import "../styles/seasons/christmas.css";` right after `globals.css:2`, so it comes after tokens.css and before the other rules. The block `@import "tailwindcss"` + imports must stay at the top. Do not put the season rules in a `@layer`, or the dark base block (unlayered) would beat them.
- Other tokens the 7 do not cover:
  - `--shadow-pixel` (`tokens.css:120`) is a fixed olive `#35492c`. It stays olive under the Christmas green (`.px-frame`, `.aw-card` filled buttons, `.aw-note`).
  - The `--px-*` art tokens (`tokens.css:128-131`) and the sprites are unchanged.
  - No tint token derives from the 7, so nothing downstream shifts.
- The existing `tokens.test.ts` already enforces "globals.css defines no colour value" (`:332`). The season file lives in its own file, so this does not conflict. The `:root` and `[data-theme=dark]` blocks check (`:336`) matches the first `:root{…}` and the dark block in globals. Season rules live in a separate file, so they do not break it.

**Test parser (`tokens.test.ts:11-22`)**
- `parseBlocks` is a flat `selector{…}` regex. It sends a selector containing `data-theme` to dark and everything else to light. This works unchanged for the season file, provided the dark selector keeps the `[data-theme="dark"]` text (as above) and the file has no nesting or media queries.
- The AA pairs run per theme at `:168-193` over `map = new Map([...lightMap, ...own])`. For a season, the effective maps are:
  - light = base light + season light.
  - dark = base light + base dark + season light + season dark.
  - This mirrors the real cascade, including a leak from season light into dark if the dark block missed a token.
- Pairs that touch the 7 tokens:
  - on-action (#fff) on workspace-action, workspace-action-hover, pixel-primary and pixel-hover, at 4.5.
  - focus on canvas, surface, cream and tile, at 3.
  - workspace-primary and workspace-action on surface and canvas, at 3.
  - pixel-primary on cream, tile and surface, at 3.
  - pixel-primary on cream as large text, at 3.
- In dark, pixel-primary is boxed in on both sides. White at 4.5 needs L ≤ 0.183. Tile (`#23271c`, L ≈ 0.019) at 3 needs L ≥ 0.157. The same band applies to the workspace-action fill in dark: L ≤ 0.183 for white, and L ≥ 0.1405 against surface.

**Init script test**
- Vitest runs in `environment: "node"` (`vitest.config.ts:16`). jsdom is not installed (`accountId.test.ts:6` says "A8: no jsdom"). A jsdom test is not available without a new dependency, which is a stack change and needs Ming.
- Use the existing pattern in `theme.test.ts:59-83`: `new Function("localStorage", "document", SEASON_INIT_SCRIPT)(stubStorage, { documentElement: { dataset: {} } })`.
  - Cover: happy path, unknown value, no last-org pointer, getItem throws, value missing.
  - The script must call `delete dataset.season` for a cleared season. A plain-object stub supports that, but a real DOMStringMap does too.
- The season script needs its own try/catch, separate from THEME_INIT_SCRIPT (`theme.ts:37`), so a storage failure cannot stop the theme script. Put it in its own `<script>` after the one at `layout.tsx:40-44`, using the same `nonce` and `suppressHydrationWarning` as at `layout.tsx:46-50`.
- Inline the registry keys with `JSON.stringify` (as `theme.ts` does for the storage key), and accept only those keys.
- `<html>` already has `suppressHydrationWarning` (`layout.tsx:37`). React does not strip the script-set `data-season` attribute, as it does not for `data-theme`.

**useTimeTint and the room map**
- `RoomMap.tsx:140,301-306` renders a flat `rgba` overlay from `TINTS` (`time-tint.ts:19-23`) with `backgroundColor: tintStyle(tint)`. It reads no CSS tokens (grep finds no `--color-workspace`, `focus` or `pixel` in RoomMap.tsx). There is no cascade interaction and no code conflict.
- The visual check is the only risk. The evening tint (`#e86a5a` at 0.14) and the morning gold tint (`#f2c14e` at 0.1) sit over a Christmas-red or Christmas-green UI. Check that the red and green seat and selection states, and the focus ring, stay distinguishable at night (`#202a3a` at 0.2) in dark. This is manual only; the tint is an overlay and does not change the token contrast results.

## Recommendations

AC: "Token test: light and dark palettes meet the existing AA pairs, set only the 7 allowed tokens and the same tokens in light and dark; the file is imported in `globals.css`."

1. Proposed `src/styles/seasons/christmas.css` values (the contrast figures are my hand calculations from the WCAG formula; the implementer must confirm them by running the test):

| Token | Light | Dark |
|---|---|---|
| `--color-workspace-primary` | `#c62839` (5.6:1 on white, 5.3:1 on canvas) | `#e5484d` (about 4.2:1 on surface) |
| `--color-workspace-hover` | `#b01f30` | `#d63a45` |
| `--color-workspace-action` | `#a6192e` (white 7.5:1) | `#d0293a` (white 5.2:1, surface 3.2:1, canvas 3.5:1) |
| `--color-workspace-action-hover` | `#8c1426` | `#b81f30` (white > 5.5:1) |
| `--color-pixel-primary` | `#1f6b3a` (white 6.5:1, cream 5.8:1) | `#2c8049` (white 4.9:1, tile 3.1:1) |
| `--color-pixel-hover` | `#17562d` | `#23693b` |
| `--color-focus` | `#2e7d4f` (about 4.5:1 on tile) | `#f2c14e` gold (about 9:1 on tile) |

   - The tight spots are dark workspace-action on surface (3.2:1) and dark pixel-primary on tile (3.1:1). If the test fails, move the lightness by a few points inside the L bands given above.
   - Light hover and dark hover values are only checked indirectly (hover tokens appear only in the white-text pairs), so any slightly darker value passes.
2. File layout:
   - A light block `[data-season="christmas"]` and a dark block `[data-season="christmas"][data-theme="dark"]`, in the order above.
   - Both set exactly the same 7 names.
3. Generalise `tokens.test.ts`:
   - `readdirSync(src/styles/seasons/*.css)`, comments stripped, parsed with the existing `parseBlocks`.
   - Per season: `ALLOWED` is the 7 names; the light name set is a subset of `ALLOWED` and equals the dark name set; the selectors contain `[data-season="<filename>"]`.
   - Merge into effective maps as described under Test parser. Run the same TEXT_PAIRS, LARGE_TEXT_PAIRS and NON_TEXT_PAIRS through a shared function. Today those pairs are written inline inside `describe.each` at `:168`; extract them to a function that takes `(label, map)`.
   - `globalsCss` contains `@import "../styles/seasons/<file>"` for each file.
   - File basenames should equal the SIM-136 registry keys. Add that assertion once `src/lib/season.ts` exports the registry, so a key without a file (or the reverse) fails the test.
4. Init script and controller (`src/lib/season.ts`):
   - Script reads a device pointer (last used org), then that org's cached season key. It validates against the inlined registry and sets or deletes `dataset.season`.
   - Controller tests also run in node (no jsdom). Test the pure helpers (cache read/write, throttle decision, storage-event handling) in plain functions, and keep the component thin.
   - Check how `RoomMap.test.tsx` renders before choosing a component test approach.
5. Manual check: dark plus the night tint on the room map, and focus-ring visibility on the red buttons in both themes.

## Risks
- A light-only override leaking into dark (the cascade trap) is mitigated only by the dark block having higher specificity plus the equal-sets test. Do not weaken either.
- Dark margins at 3.1 to 3.2:1 are slim; small tweaks to canvas, tile or surface tokens in tokens.css would break them. This is covered by the test, not a silent risk.
- `--shadow-pixel` and the `--px-*` art stay base-coloured, so the Christmas look is partial on the sign-in world (green frame with olive ledge). That is within the 7-token scope (D146) but visible.
- Adding jsdom would be a stack change; avoid it.
- The init script runs before paint on every route, including the sign-in and pre-org screens. A throw must never leave the page without `data-theme`, hence the separate try/catch and separate script.

## Open questions
- Is the exact palette (red/green plus gold focus in dark) acceptable to Ming, or is there a brand brief? The values above are proposals chosen only to pass AA.
- Should the `--shadow-pixel` olive ledge follow the season? Not in the 7-token list, so I assume no (follow-up).
- Should the registry live in SIM-136's `src/lib/season.ts` only, with this ticket's tests reading it from there? Confirm SIM-136's export name before implementing, since the ticket can start before SIM-136 merges.

Files read: `/home/user/simap/work/tickets/SIM-137/ticket.md`, `/home/user/simap/src/styles/tokens.css`, `/home/user/simap/src/app/globals.css`, `/home/user/simap/src/app/layout.tsx`, `/home/user/simap/src/lib/color/tokens.test.ts`, `/home/user/simap/src/lib/color/contrast.ts`, `/home/user/simap/src/lib/theme.ts`, `/home/user/simap/src/lib/theme.test.ts`, `/home/user/simap/src/ui/roomlayout/useTimeTint.ts`, `/home/user/simap/src/ui/roomlayout/RoomMap.tsx`, `/home/user/simap/vitest.config.ts`.
