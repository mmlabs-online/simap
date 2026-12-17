# BUG-036: "What's new" office scene loads office.png without the atlas version, so a cached old image shows wrong props after a repack

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P3 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | local (review of SIM-224) |
| Introduced in | unknown (the NTF-02 "What's new" header) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | [#504](https://github.com/mmlabs-online/simap/pull/504) |

## Report
Found by the SIM-224 reviewer (2026-12-17); Ming: "tạo ticket sửa OfficeScene tải office.png không kèm phiên bản".

## Environment
- Any browser that cached `/sprites/office.png` before an atlas repack (e.g. SIM-224 widened the kiosk frame and shifted other frames in the shelf pack).

## Steps to reproduce
1. Open the app so the browser caches `/sprites/office.png`.
2. Deploy a repacked atlas (frame coordinates change; `office.json` `meta.version` changes).
3. Open the "What's new" card.

## Expected
- The office scene shows the right props (wall, window, whiteboard, lamp, plant, coffee) from the new atlas.

## Actual
- The scene uses the new coordinates from `officeScene.ts` on the cached old image, so props can be cropped wrong until the cache expires.

## Root cause
**Suspected (confirmed by reading):** `src/ui/announcements/OfficeScene.tsx:9` sets `backgroundImage: "url(/sprites/office.png)"` with no cache buster, while the map loader adds `?v=<meta.version>` (`src/ui/roomlayout/loadAtlas.ts:23-30`).

## Scope
- Load the office scene image with the same `?v=<atlas version>` as the map loader, without shipping the whole `office.json` to the client (e.g. a version constant next to `SCENE_PROPS` in `officeScene.ts`, checked against `public/sprites/office.json` `meta.version` by the existing officeScene test, so a repack that forgets it fails the tests). Planner picks the smallest safe way.

## Out of scope
- Other caching of sprites; the map loader; the atlas packer beyond what the check needs.

## Acceptance criteria
- [ ] A regression test fails on `main` before the fix and passes after: the rendered scene's background URL carries `?v=` with the current `office.json` `meta.version`.
- [ ] A repack that changes `meta.version` without updating the scene fails a test.
- [ ] All checks pass.

## Technical notes
- `public/sprites/office.json` `meta.version` is a string (e.g. `d8e281af82f4`); `loadAtlas.ts` URL-encodes it.

## Notes / answers from Ming
- 2026-12-17 "Duyệt, cho merge": Plan approved (2026-12-17, batch 2026-12-17-2). Merge approved (2026-12-17, batch 2026-12-17-2).

## Handoff
- 2026-12-17 — claude — claimed (batch 2026-12-17-2); fast lane (XS, Gate none): no consult, planner on sonnet.
- 2026-12-17 — claude — plan READY (planner, sonnet): OFFICE_ATLAS_VERSION + officeSceneImageUrl(); tier low.
2026-12-17 — claude — batch 2026-12-17-2, attempt 1: planner (sonnet) → implementer → reviewer PASS (no findings). Regression test fails on main, passes after. Checks: format, typecheck, layers 2479, tests 10214, build. Next: PR, CI, merge (Merge approved, batch 2026-12-17-2).

### 2026-12-17 — batch 2026-12-17-2 — MERGED
- PR [#504](https://github.com/mmlabs-online/simap/pull/504) squash-merged by the agent (medium; Merge approved (2026-12-17, batch 2026-12-17-2)).
