# Security review — GAME-020

## Attempt 1

## Security review: GAME-020 attempt 1 (read-only)

**Verdict: no blockers, nothing that must be fixed.** I found no 🔴 and no 🟡 issues. Below are four 🟢 notes and two follow-ups.

**How I checked:** I had no shell in this session, so I could not run `git diff` against `origin/feature/change-game-ui` or any of the checks. I read the current branch files directly with Read and Grep: the focus files, the migrator, `look-options.ts`, and the `character-options` and `wardrobe-items` route permissions.

### Findings

**R6 (org scoping): no cross-org option ids reach the wire.**
- **Migration joins.** All five option joins match on the member's own `org_id` (`sk/hc/sh/pa/hs.org_id = m.org_id`, `/home/user/simap/db/migrations/20261205090000_members_pixel_look_copy.sql:39-43`). The copy-table insert takes `org_id` from the member row (`:28-30`). The `_after` update joins on `(org_id, member_id)` (`:45-47`).
- **Chat and @ list.** `MESSAGE_FROM` joins `members a on a.org_id = m.org_id` (`/home/user/simap/src/server/chat/sql.ts:5`). The mentionable query keeps `where m.org_id = $1` (`/home/user/simap/src/server/chat/mentionable.ts:38`).
- **Option reads.** `readLookOptions` filters every option table by `org_id = $1` (`/home/user/simap/src/server/character-options/look-options.ts:22,32,45`).
- **Why ids cannot leak.** `characterOfStored` → `fromRefs` (`/home/user/simap/src/lib/character-look/resolve.ts:53-92`) only looks up refs in the org-scoped `opts`. A foreign or unknown id finds nothing and falls back to the derived look. The resulting `CharacterLook` holds only hex colours, a style number and item builtin keys. It contains no option ids, so `author.character` and `members[].character` cannot carry another org's ids. The same holds for the layout path (`/home/user/simap/src/server/layout/layout.ts:234-250`).
- **`members_pixel_look_copy`** has `org_id uuid not null` and pk `(org_id, member_id)` (`:18-26`). The app never reads it. Only the migration, the README, `scripts/schema-check.mjs` and `look-copy.db.test.ts` mention it.

**R7: no new or late 401/403.**
- The removed route only drops endpoints; old clients now get 404 instead.
- In chat, `readLookOptions` is a read that runs after the existence checks. Domain refusals stay 404/422. Nothing new returns 401 or 403 after a write.
- **🟢 Note (existing before this ticket, not changed here):** `withLookLock` and `resetOwnLook` return `403 member_deactivated` from the service layer, not from the auth wrapper (`/home/user/simap/src/server/members/look.ts:18,60,137`). Both run before any write and inside a transaction that rolls back, so R7's "before any side effect" part holds. The literal wording ("only from the auth wrapper") does not. This dates from GAME-018. See follow-ups.

**Migration safety**
- **Transaction.** The migrator wraps each file in a transaction (`/home/user/simap/db/migrator.js:265-281`). The file's `set local lock_timeout = '5s'` and `statement_timeout = '60s'` replace the migrator's 10s / 5min defaults for this file only. If anything fails, the whole file rolls back and nothing is recorded in `schema_migrations`. The migrator prints only the error message, never the PG `detail`. The abort message contains only a count, no row values (`:55`).
- **Nothing destructive.** There is no `drop`, `delete`, `truncate` or `set pixel_look`. `members_pixel_look_check` is untouched.
- **No update triggers on `members`.** My grep for `before/after update … on members` in `db/migrations` found none, so the bulk update fires nothing else.
- **No conflicting lock order.** The lock is `share row exclusive` on `members` and the option tables are plain reads.
- **🟢 Note on the lock queue:** while the lock request waits (up to 5s), it blocks every later writer to `members` (sign-in provisioning, profile saves) behind it. Once granted, it is held for the rest of the file. `members` is small, so this is acceptable, and a timeout fails the file cleanly. Worth one line in the deploy note: expect a short write stall on `members`.
- **🟢 Note on the `smallint` cast:** `(m.pixel_look ->> 'style')::smallint` (`:43`) would throw a generic cast error rather than the GAME-020 P0001 message if a malformed style ever existed. `members_pixel_look_check` bounds style to 1-3, so this cannot happen today. Even if it did, the result is still a clean abort and rollback. No change needed.
- **Re-runs and copied values.** Re-running is harmless: `on conflict do nothing`, `pixel_look_v2 is null`, `_after is null`. Copied refs come only from the member's own org's rows.

**Secrets and audit meta**
- No secrets, env values or credentials in any focus file.
- `useMyCharacter.ts` and `pixel-look-api.ts` call only same-origin `/api/me`, `/api/me/look`, `/api/character-options` and `/api/wardrobe-items` through the bearer `apiFetch`. The last two are `tier: "user"`, so ordinary members do get their real look on the welcome card.
- Audit meta in `look.ts:114,152` holds only `fields`, `self` and the member's own-org look refs. It existed before this ticket and holds nothing sensitive. The migration writes no audit and does not touch `updated_at`.
- **🟢 Note:** the new table keeps each member's index look indefinitely. This is not sensitive data, and no code path deletes members, so it is fine. It goes away with the planned cleanup drop (plan Q3).

**Leftover-reader check.** Grep for `pixel_look([^_]|$)`, `/api/me/pixel-look` and `getIndexLook` in non-test `src` finds only a doc comment in `/home/user/simap/src/lib/character-options/seed.ts:63`. The three deleted files are gone, and only `pixel-look-v2.ts` remains in `src/lib/validate`.

### Follow-ups (out of scope)
1. Move the `member_deactivated` 403 out of `src/server/members/look.ts` and into the auth wrapper, or change it to a domain code (409/422), so R7's wording holds literally. This dates from GAME-018.
2. For GAME-020.1: use the same `lock_timeout` / `statement_timeout` and `share row exclusive` pattern. Mention the brief write stall on `members` in the release note. Make sure the catch-up's abort message, like this one, never includes row values.

### Summary
The new reads and the copy migration are scoped to the caller's org. The wire `character` objects contain no option ids at all, so nothing from another org can leak. R7 is unchanged. The migration does nothing destructive, stops cleanly on timeout or error, and the copy table has `org_id` and an org-first primary key. No secrets reach client code or audit meta. Security has no objection to PASS, provided the standing checks (`format:check`, `typecheck`, `check:layers`, `test`, `build`, `schema:check`, `test:db`) are green; I could not run them here.
