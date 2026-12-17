# SIM-224: SiLoteri kiosk as big as the whiteboard, with jackpot and countdown on a large LED (GAM-04, D214)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, db, art |
| Gate | plan-approval |
| Depends on | SIM-223.1 |
| Needs Ming | — (art reviewed in the PR) |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | [#502](https://github.com/mmlabs-online/simap/pull/502) |

## Goal
The jackpot and the countdown are readable on the map at a glance: the kiosk is as big as the whiteboard and its large LED shows both (Ming: "Thay đổi Kiosk bán vé, nó phải to như Whiteboard để hiển thị số tiền jacbot và count down").

## Scope reference
Spec LAY-07 (*SiLoteri kiosk*, footprint), GAM-04 (*Living kiosk*), GAM-03 (*Where*); D214 (2026-12-17); D210, D138.

## Scope
- **Footprint 2 × 1** like `whiteboard`, art 64 × 48 (may overhang up to 32 px upward); still blocking, fixed size, one per org.
- **Art:** Claude redraws `assets/art/export/kiosk.lottery.png` as a standing machine whose head is mostly one large LED screen, with the three lamps (style guide; D138); `pnpm sprites:pack`. Ming reviews it in the PR.
- **LED:** two lines at once — jackpot (full number with separators while it fits, else compact like "1.2M") above, countdown below; update `KIOSK_FACE`, `KIOSK_LED`, `KIOSK_LAMPS`, `KIOSK_BOARD` and the LED view (`src/lib/lottery/led.ts`, `kiosk-view.ts`, `KioskDisplay`); off/settling states and reduced motion as today; the draw moment's rolling digits and winner bubble re-centred on the wider art.
- **Buy button and face direction** re-centred for the 2-tile kiosk (`kioskBuyAnchor`, `kioskFaceDir`, `kioskNearFor`): "near" = within 2 tiles of the nearest kiosk tile, client and server (GAM-03).
- **Migration (forward-only, expand-safe):** widen the `kiosk.lottery` library rows (every org, and the new-org seed) and every placed kiosk to 2 × 1, keeping the left tile; an overlap with another item is kept for the Admin to fix. The previous image must keep working with the widened data.

## Out of scope
- Panel and Buy sheet changes; more kiosks per org; sounds.

## Acceptance criteria
- [ ] The kiosk renders 2 × 1 (64 × 48 art) in the layout editor palette, room maps and check-in view; new and existing placements are 2 × 1.
- [ ] The LED shows jackpot and countdown together on two lines, legible at the default zoom; off and settling states as GAM-04; reduced motion static.
- [ ] Buy button, buying pose and the near check use the whole 2-tile kiosk (client and server tests).
- [ ] Migration applied in `pnpm test:db`; `pnpm schema:check` passes; previous image compatible (R2).
- [ ] Ming approves the new art in the PR.

## Test plan
- Unit: LED layout for jackpot widths and countdown; anchors and near/face for a 2-tile kiosk.
- DB: migration widens library rows, the seed and placed kiosks; overlap kept.
- Manual (Ming): kiosk on a map at default zoom, both lines readable; walk up from either side.

## Notes / answers from Ming
- 2026-12-17 Plan approved (2026-12-17, batch 2026-12-17-1): "Duyệt theo mặc định" — Q1 LED formats (3:41:12 / 41:12, commas to 999,999 then 1.2M, "---" pending; fix spec example), Q2 last-column kiosk moved one tile left, Q3 overlap accepted, Q4 off-with-pending shows the jackpot to be paid. High tier: Ming merges.
- 2026-12-17 "Máy đứng, màn to"; "Cả hai cùng lúc, 2 dòng"; "Tự mở rộng sang phải" (D214).

## Handoff
- 2026-12-17 — claude — claimed (batch 2026-12-17-1); consults: database-optimizer, ux-architect.
- 2026-12-17 — claude — plan READY (planner); predicted tier high (db/migrations). Questions Q1–Q4 for Ming with defaults.
2026-12-17 — claude — batch 2026-12-17-1, attempt 1: consults (database-optimizer, ux-architect) → planner → implementer → reviewer PASS (no 🔴/🟡) + security PASS. Checks: format, typecheck, layers 2478, tests 10175, build, migrate:smoke, test:db 1428, schema:check 667. Tier high: Ming reviews the art and merges.

### 2026-12-17 — batch 2026-12-17-1 — MERGED
- PR [#502](https://github.com/mmlabs-online/simap/pull/502) squash-merged by Ming (high; High: merged by Ming himself; art approved by merging).
