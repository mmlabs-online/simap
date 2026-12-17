Status: READY

# Plan — BUG-036: "What's new" office scene loads office.png without the atlas version

## Scope summary
Ticket Scope: "Load the office scene image with the same `?v=<atlas version>` as the map loader, without shipping the whole `office.json` to the client (e.g. a version constant next to `SCENE_PROPS` in `officeScene.ts`, checked against `public/sprites/office.json` `meta.version` by the existing officeScene test, so a repack that forgets it fails the tests). Planner picks the smallest safe way."

Root cause confirmed: `src/ui/announcements/OfficeScene.tsx:9` has `backgroundImage: "url(/sprites/office.png)"` with no cache buster; `src/ui/roomlayout/loadAtlas.ts:23-29` appends `?v=${encodeURIComponent(version)}`.

Chosen fix: a hand-kept constant `OFFICE_ATLAS_VERSION` in `officeScene.ts` plus a pure helper `officeSceneImageUrl()` that builds the URL, with a test comparing the constant to `office.json` `meta.version`.
Why not have the packer write it: `scripts/sprites/pack.mjs` (version computed at line 373, `meta.version` written at line 250) and `recolour-atlas.mjs:146` do NOT touch `officeScene.ts` today. Only `officeScene.test.ts` checks the coordinates. Making the packer rewrite a TS source is a larger change (and a second writer, since recolour-atlas also changes the version), and the ticket's Out of scope rules out touching the packer. The existing pattern (hand-kept frames, test fails loudly on repack) stays consistent. Cost: a repack that changes the version needs a one-line constant update, and the test message tells the developer the new value.
Note: `committed-atlas.test.ts:89` already guarantees `meta.version` == sha256(office.png)[0..12], so equality with `meta.version` also means the URL tracks the real image content.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test fails on `main` before the fix and passes after: the rendered scene's background URL carries `?v=` with the current `office.json` `meta.version`. | `pnpm test src/ui/announcements/OfficeScene.test.tsx`. It renders `<OfficeScene />` with `renderToStaticMarkup`, reads `meta.version` from `public/sprites/office.json`, expects every prop div's markup to contain `/sprites/office.png?v=<encodeURIComponent(version)>` and none to contain the bare `url(/sprites/office.png)`. On `main` it fails (no `?v=`). |
| 2 | A repack that changes `meta.version` without updating the scene fails a test. | `officeScene.test.ts › OFFICE_ATLAS_VERSION equals office.json meta.version`. Reviewer temporarily edits the constant (e.g. to `"000000000000"`) and sees this test and the OfficeScene test fail. |
| 3 | All checks pass. | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` (see `.claude/loop.config.md` → Checks). |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/announcements/officeScene.ts` | Add `export const OFFICE_ATLAS_VERSION = "<current meta.version from public/sprites/office.json>"` and `export function officeSceneImageUrl(): string` returning `/sprites/office.png?v=${encodeURIComponent(OFFICE_ATLAS_VERSION)}`. Update the header comment (test also checks version). | Pure logic beside `SCENE_PROPS`; no client bundle of office.json. | No |
| `src/ui/announcements/OfficeScene.tsx` | Line 9: `backgroundImage: \`url(${officeSceneImageUrl()})\``; import the helper (line 1). | The actual bug fix. | No |
| `src/ui/announcements/officeScene.test.ts` | Add tests: constant equals `meta.version`; `officeSceneImageUrl()` format and URL-encoding. | Criterion 2. | No |
| `src/ui/announcements/OfficeScene.test.tsx` (new) | Render test described above (regression). | Criterion 1. | No |

R1: all files in `src/ui/**`, importing only siblings; no server or `@/lib` import needed. The test reads `public/sprites/office.json` via `node:fs` as the existing test does.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `OfficeScene.test.tsx › every prop background carries ?v=<office.json meta.version>` (FIRST; regression, fails on main) | Rendered markup contains `/sprites/office.png?v=<encoded version>` for all `SCENE_PROPS` frames and no bare `url(/sprites/office.png)`. |
| `officeScene.test.ts › OFFICE_ATLAS_VERSION equals public/sprites/office.json meta.version` | Repack without constant update fails; assertion message names the new value. |
| `officeScene.test.ts › officeSceneImageUrl URL-encodes the version` | Format `/sprites/office.png?v=...`; encoding checked by asserting the output equals `/sprites/office.png?v=${encodeURIComponent(OFFICE_ATLAS_VERSION)}` (constant is hex, so also assert the helper is the only place building the URL via the component test). |

Existing edge cases in `officeScene.test.ts` (frame coordinates, atlas width) stay unchanged.

## Approach
1. Read the current `meta.version` from `public/sprites/office.json` (Grep `"version"`), add the constant and helper to `officeScene.ts`.
2. Use the helper in `OfficeScene.tsx` line 9. Keep `"url(...)"` unquoted like today (a hex version has no special characters; `encodeURIComponent` keeps it safe).
3. Write the tests; first confirm `OfficeScene.test.tsx` fails on the unfixed component (stash the `.tsx` change or write the test first), then passes.
4. Run `pnpm test src/ui/announcements`, then the full checks.

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Predicted tier: Low (only `src/ui/**` and tests; no High path in `loop.config.md`, no auth, DB or config files).
- Hotspots: `officeScene.ts`, `OfficeScene.tsx` and `officeScene.test.ts` were last edited by SIM-224 (already merged per the ticket). The batch sibling tickets are not known to touch them; if another open ticket edits them, expect a rebase.
- If `public/sprites/office.json` changes before this ticket merges (another repack), the constant must match the version at merge time; the test enforces that.
- `renderToStaticMarkup` in the node test environment (`vitest.config.ts:16`) is enough, as `WhatsNewDialog.test.tsx` does.

## Blocking questions
None.

## Split proposal
None. Estimated change is under 60 lines.
