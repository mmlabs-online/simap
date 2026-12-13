# SIM-119.6: Room plan image storage and API (LAY-08 phase 2)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-119.5b |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-13 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/469 |

## Goal
An Admin can upload, read, replace, remove and set the opacity of one floor-plan image per room, stored in Postgres, org-scoped and audited (LAY-08 phase 2, D200).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 2: image input (floor plan or sketch); §4 Room plan image and AiLayoutRun rows; §8 Config.
- `work/decisions.md` D200 (OQ-228 to OQ-239 at their defaults), D20, D110–D117, D121, D192 (Postgres image precedent); R1, R2, R6, R7.

## Scope
- Expand-only migration: `room_plan_image` table (org, room, media type, width, height, size, sha256, bytes, opacity 0–100 step 10 default 40, version, uploaded by/at); FK (org, room) → room on delete cascade.
- Shared static-image validator in `src/lib/validate/` (generalise the chat-image PNG/JPEG checks and metadata strip; ≤ 2 MB, sides 1–2,048 px).
- `PUT/GET/PATCH {opacity}/DELETE /api/rooms/[id]/plan-image` (Admin only; GET with sha256 ETag and 304; `Cache-Control: private, no-cache`).
- The editor room read gains `planImage: { width, height, opacity, version } | null` for Admins only.
- Audit `room.plan_image_set` / `room.plan_image_remove` (meta: width, height, size; no bytes); opacity changes not audited.

## Out of scope
- Editor background UI (SIM-119.6b), AI input (SIM-119.6c–e).
- Moving/scaling/rotating the image, more than one image per room, PDF (OQ-239).

## Acceptance criteria
- [ ] PUT with a valid PNG or JPEG stores it (metadata stripped), replaces any earlier image and bumps its version in one transaction; audited as `room.plan_image_set`.
- [ ] Over 2 MB or a side over 2,048 px answers 422 `image_too_large`; a bad header, APNG or another type answers 422 `image_invalid`; nothing is written.
- [ ] GET returns the bytes with an ETag from the sha256 and answers 304 on `If-None-Match`; PATCH sets opacity (0–100, step 10; else 400); DELETE removes it and is audited as `room.plan_image_remove`.
- [ ] A non-Admin gets 403 from the auth wrapper before any side effect (R7); another org's room or a room without an image is 404 (R6).
- [ ] Deleting the room deletes its image in the same transaction (cascade); the editor room read shows `planImage` to Admins only.
- [ ] All checks pass.

## Technical notes
- Precedent: `db/migrations/20261211150000_chat_images.sql`, `src/lib/validate/chat-image.ts`, `src/server/chat/images.ts`, `src/server/request/read-bytes.ts` (streamed body cap). No `sharp` (D192).
- Check whether ROO-01's delete text needs a line about the cascade (PM flag).

## Test plan
- Unit: validator limits and types; route mapping.
- DB (`pnpm test:db`): replace bumps version; cross-org 404; cascade on room delete; audit rows; no write on refusal.
- Manual: Ming checks after merge where the ticket changes what Admins see.

## Notes / answers from Ming
- 2026-12-13 Ming: "OQ theo mặc định, commit spec rồi tạo ticket luôn" — OQ-228 to OQ-239 at their defaults (D200); LAY-08 phase 2 split into SIM-119.6 (storage and API), SIM-119.6b (editor background), SIM-119.6c (provider image input), SIM-119.6d (AI steps, server), SIM-119.6e (AI dialog).

- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3 (kept for the split).
- 2026-12-01 user (brainstorm session): scope of LAY-08 settled (D110–D117). Image input is a later phase (D110).

- Plan approved (2026-12-13, batch 2026-12-13-2); all batch questions by default.
- Merge approved (2026-12-13, batch 2026-12-13-2) — D202 (High, named by Ming).

## Handoff

### 2026-12-13 — claude — DONE
- Agent calls: 6, tokens ~0.48M (database-optimizer×1 37k, api-platform-engineer×1 60k, planner×1 132k, implementer×1 96k, reviewer×1 ~60k, security auditor×1 51k).
- Done: `room_plan_image` table (expand-only migration 20261213150000, after SIM-205's), shared static-image validator (chat unchanged), PUT/GET/PATCH/DELETE `/api/rooms/[id]/plan-image` (Admin only; ETag/304 before reading bytes; replace keeps opacity and bumps version; PATCH no version/no audit; DELETE 204/404), audit set/remove, Admin-only `planImage` in the layout read, ROO-01 cascade clause. Review PASS attempt 1; security no 🔴/🟡.
- In progress / next: PR; merge approved by Ming (High, named; D202).
- Gotchas: version restarts at 1 after remove + re-upload (6b: drop cache when planImage is null; 6d: compare sha256 too); planImage also appears in save/resize responses and the layout-AI context; follow-up: cut JPEG output at EOI / refuse trailing bytes in the shared validator (chat too).

### 2026-12-13 — orchestrator (batch 2026-12-13-2)
- PR https://github.com/mmlabs-online/simap/pull/469 merged by agent (squash 1fb4aed): CI green, risk:high, High tier named by Ming (D19, D202). State MERGED.
