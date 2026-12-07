# Security review — SIM-140.1

## Attempt 1
Agent: security-ai-generated-code-auditor (read-only; no shell in this run, files read directly).

**Result: no 🔴 blockers, no 🟡 findings.**

### Checked
1. Save rejects unknown sprites with no registry fallback: `src/server/layout/save.ts:168-171` calls `checkLayoutRulesSpec(..., catalogSpecs(rows))` without fallback (comment kept at :167); `item-spec.ts:151-166` yields `null` for keys without a catalog row / registry spec; `validate/layout.ts:89-93` `spriteOk` false on `null` → `layout_unknown_sprite` (:150) → 422 before any write (`save.ts:173`). R7 unaffected. Lookups use `Map.get`/`Map.has` (no prototype keys).
2. R6: no query changed; all SQL in `save.ts` goes through `orgQuery` with `org_id = $1`; `server/layout/layout.ts:140-145` builds the lookup from the org-scoped `map_items` read.
3. Rotation/kind checks not weaker: `layout.ts:158-159`, `:172-173`, `:227-228`; kinds only from the registry group (`item-spec.ts:113-119`), never from catalog `group_name`; seat anchors still checked (`layout.ts:79-80`).
4. Read path keeps the registry fallback (`layout.ts:212-215`), same as the old `catalogFootprints(rows, registryFootprints)`.

### Notes
- 🟢 `item-spec.ts:156`: `custom` input accepted but ignored → custom rows give `null` and are refused (safe default). SIM-140.3 must keep `kind` to `fixture`/`floor` (never seat/chair, OQ-112), values from server-read catalog columns only; security review then.
- 🟢 Plan assumption A1 changes which 422 code is returned for a save with both a registry-only key and a bad rotation (`layout_bad_rotation` → `layout_unknown_sprite`); still a refusal before side effects.

### Follow-ups
- Plan debt A2/A3 (route pre-check, `refuseNewHidden` and custom floor keys) belong to SIM-140.3; save path fails closed today.
