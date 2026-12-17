# SIM-248 security review (branch claude/zen-newton-sm297o @ 70adffd0)

Reviewer: security-ai-generated-code-auditor (report saved by the orchestrator; the agent had no write tool).

**Verdict: PASS (security).** 0 🔴, 0 🟠, 2 🟡 notes.

## Checks
- **R6 org scoping: OK.**
  - The pet is resolved by `petOfStored` against `lookOpts` (`src/server/presence/read.ts:22`, `:53`).
  - `lookOpts` comes from `readLookOptions(db, scope)`, which reads `wardrobe_items where org_id = $1` through `orgQuery` (`src/server/character-options/look-options.ts:46`).
  - A stored pet id from another org resolves to null. This is tested by L14 (`src/server/presence/lobby-read.db.test.ts:385`).
  - The presence SQL is still scoped by `p.org_id = $1` (`read.ts:47-48`). No new SQL was added.
- **Private item leakage: OK.**
  - The only new field is the draw key.
  - Locked items are refused on save with `item_locked` (`src/server/members/look.ts:24`).
  - Seated members already expose pets the same way (`src/server/layout/layout.ts:247`).
- **Client validation: OK.**
  - `isPetDrawKey` (`src/lib/presence/home.ts:32`) checks against `/^pet\.[a-z0-9][a-z0-9_-]{0,63}$/`, anchored at both ends.
  - That pattern allows no path or URL injection.
- **Dev demo: OK.**
  - `src/app/dev/roommap-lobby/page.tsx:5-9` serves the page only when NODE_ENV is development and calls `notFound()` otherwise.
  - The fixtures use built-in pet keys only.
- **R7: OK.** The route is wrapped in `withAuth` and adds no late 401/403 and no new write.
- **R3: OK.** No new env vars, secrets or logging.

## Findings
1. 🟡 Worn pets that an Admin has hidden are still drawn. This is by design: the seat path does the same, and it is covered by `src/lib/character-look/resolve.test.ts:337`, `:346`. Fix: none.
2. 🟡 An uploaded pet's key `pet.u-<id>-<version>` shows the item id to members of the same org. Seated members already expose it the same way. Fix: none; the uploaded-image route must stay org-scoped.
