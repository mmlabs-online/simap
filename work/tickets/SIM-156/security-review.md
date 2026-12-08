# Security review — SIM-156

## Attempt 1

Verdict: PASS from a security point of view. No blockers, nothing that must be fixed. Reviewed the files in plan.md and impl-log.md with Read and Grep (no shell, no git diff).

### Findings

🟢 **R7, refusal before any write, 422.** `src/app/api/rooms/[id]/layout/route.ts:36` calls `parseLayoutSave(...)` (`checkLayoutBasics`); line 37 returns 422 for any code but `invalid_request`, before `saveRoomLayout` at line 38. No new 401/403. `route.test.ts:209` checks 422 `jukebox_limit` and that `saveRoomLayout` is never called.

🟢 **Enforced on the server, not only in the editor.** The single check is `src/lib/validate/layout.ts:170-171` in `checkGridSpritesRotations`, used by `checkLayoutBasics` (route, before the DB) and `checkLayoutRulesSpec`: the save under lock (`src/server/layout/save.ts:164-170`) and the editor (`draft.ts:99`). The refusal throws before the fixtures delete/insert (save.ts:206-229). Save replaces all fixtures of the room, so the payload count is the room's count; under the save lock two concurrent saves cannot both pass. save.ts is the only server code inserting into `layout_fixtures`, and nothing updates it. `layout.db.test.ts:802-809` asserts the 422 and an unchanged snapshot (not run by this reviewer; CI must confirm).

🟢 **Exact key match cannot be bypassed.** `sprite === "jukebox"`; sprite names are checked against the registry/catalog first, so variants fail as `layout_unknown_sprite`; `custom.<n>` keys can never be "jukebox".

🟢 **R6.** No new queries; save and catalog queries go through `orgQuery` with `org_id = $1` from `ctx.scope`; draw list and overlay use only the org-scoped layout.

🟢 **No injection or unsafe rendering.** `src/ui/roomlayout/JukeboxOverlay.tsx` renders an empty `<button type="button">` with a static `aria-label` from `src/ui/copy/music.ts` and numeric styles from `screenRect`; no `dangerouslySetInnerHTML`, URL or user string; `onOpen` is the no-op stub (CheckinPage.tsx:408, 428). No secrets or env (R3).

💭 No DB constraint for one jukebox per room (app-enforced). A room that somehow had two would be refused on its next save until an Admin removes one; unlikely, since the key arrived today. No action.

💭 Existing ordering in save.ts: `map_items_seed` (save.ts:143-147) runs before the rule check; the refusal rolls the transaction back, 422, R7 unaffected.

### Follow-ups (out of scope)
- SIM-159: render track titles and metadata as text, never HTML; playback and playlist routes keep org scope and R7 ordering.
- Until SIM-159, the button has `aria-haspopup="dialog"` but opens nothing (accessibility only).
