# SIM-119.6c: Image input in the AI provider adapters

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-119.5b |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-13 |
| Claimed by | — |
| PR | — |

## Goal
The AI provider port can send one optional image with a JSON request: a Claude base64 image block and a Gemini `inlineData` part, with a new `ai_image_unsupported` failure when the model refuses images (LAY-08 phase 2, D200).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 2: image input (floor plan or sketch); §4 Room plan image and AiLayoutRun rows; §8 Config.
- `work/decisions.md` D200 (OQ-228 to OQ-239 at their defaults), D20, D110–D117, D121, D192 (Postgres image precedent); R1, R2, R6, R7.

## Scope
- `AiJsonRequest` gains an optional image (media type `image/png` / `image/jpeg` + bytes); at most one.
- Claude adapter: image content block (base64 source) before the text; Gemini adapter: `inlineData` part before the text.
- New AI failure code 422 `ai_image_unsupported` with reason `image_unsupported` in the fixed allowlist (`src/lib/ai/failure.ts`), recorded as `provider_error`; copy in `src/ui/copy/`.
- Image bytes never reach logs (fixed codes only, §8).

## Out of scope
- Loading the room image and using it in steps 0–2 (SIM-119.6d). Model picker changes (OQ-236).

## Acceptance criteria
- [ ] A request with an image produces the documented Claude and Gemini request shapes (image first, then text); without one the requests are unchanged.
- [ ] A provider refusal of the image maps to 422 `ai_image_unsupported` with reason `image_unsupported`.
- [ ] Request assertions refuse more than one image or another media type (programmer error).
- [ ] No image bytes or base64 appear in logs or error messages.
- [ ] All checks pass.

## Technical notes
- `src/server/ai/types.ts`, `anthropic.ts`, `gemini.ts`, `request.ts` (no outgoing size cap today; consider a guard), `src/lib/ai/failure.ts`. D112: no SDK, no new host, no env.
- Architect: base64 adds ~33 % on the wire; Claude downscales above ~1,568 px / 1.15 MP.

## Test plan
- Unit: adapter request bodies with and without an image (fetch mocked); refusal classification; log redaction.
- Manual: Ming checks after merge where the ticket changes what Admins see.

## Notes / answers from Ming
- 2026-12-13 Ming: "OQ theo mặc định, commit spec rồi tạo ticket luôn" — OQ-228 to OQ-239 at their defaults (D200); LAY-08 phase 2 split into SIM-119.6 (storage and API), SIM-119.6b (editor background), SIM-119.6c (provider image input), SIM-119.6d (AI steps, server), SIM-119.6e (AI dialog).

- Plan approved (2026-12-13, batch 2026-12-13-2); all batch questions by default.
- Merge approved (2026-12-13, batch 2026-12-13-2) — D202.

## Handoff
Reviewer PASS (attempt 1); security auditor no 🔴, one 🟡: MAX_IMAGE_BYTES (5,000,000 raw) is loose vs Claude's 5 MB base64 limit — moot for plan images (2,097,152 raw ≈ 2.8 MB base64), follow-up. Agents: planner 1, implementer 1, reviewer 1, security-auditor 1, ~0.13M subagent tokens.

### 2026-12-13 — orchestrator (batch 2026-12-13-2)
- PR https://github.com/mmlabs-online/simap/pull/470 merged by agent (squash 8fbfbb3): CI green, risk:medium, Merge approved (D202). State MERGED.
