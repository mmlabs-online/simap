# Security review — SIM-229.3 (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: PASS. No blockers and nothing that must be fixed.**

I read the changed files directly because I could not run git: `/home/user/simap/src/server/presence/read.ts`, `/home/user/simap/src/server/presence/sql.ts`, `/home/user/simap/src/server/character-options/look-options.ts`, `/home/user/simap/src/lib/presence/types.ts`, `/home/user/simap/src/lib/presence/home.ts`, `/home/user/simap/src/lib/character-look/resolve.ts` (`characterOfStored` and `parseCharacterLook`), `/home/user/simap/src/app/dev/roommap-lobby/*` and `/home/user/simap/src/server/presence/lobby-read.db.test.ts`. I compared them with `/home/user/simap/src/server/layout/layout.ts`.

### Findings

- 🟢 **R6 org scoping holds.** `read.ts:29-40`: the presence query goes through `orgQuery`, which passes the token's org as `$1`. Every join repeats `org_id`: `PRESENCE_FROM` in `sql.ts:8-10`, plus `m.org_id = p.org_id` at `read.ts:36`. `readLookOptions` (`look-options.ts:13-48`) filters all three tables with `org_id = $1` through `orgQuery`, using the same `scope`. Two DB tests cover this: L10 ("another org's lobby row is never read", `lobby-read.db.test.ts:311`) and L13 ("character uses only the token org's look options", `:370`, which hides org B's colours and checks org A's answer is unaffected).

- 🟢 **No new data leak.** `read.ts:34` adds only `m.pixel_look_v2`. The response does not include the raw value. It includes only the result of `characterOfStored` (`resolve.ts:110-122`), which builds a normalised `CharacterLook` (skin, hair, style, top, pants, face, headwear, `hand: null`) from the org's options and falls back to a seed-derived look. The same field is already shown to every org member through layout seat views (`layout.ts:90, 252-255`), so the lobby path adds nothing new. Email and `sub` are still not selected. No pet is sent, which matches Q4 (`home.ts:25`); `layout.ts:247` adds `petOfStored`, but `read.ts` does not. The rest of the select and its `where` clause (active rows, `m.status = 'active'`, `findVisibleRoom` check at `:26`) are as before.

- 🟢 **Client parsing is strict.** `lobbyWho` (`home.ts:26-29`) runs the wire value through `parseCharacterLook` (`resolve.ts:161-184`), which rejects anything off-spec:
  - The value must be a plain object with exactly the expected keys (`onlyKeys`), so `__proto__` or extra keys are rejected.
  - Colours must match `/^#[0-9a-f]{6}$/i`.
  - `style` must be a safe integer from 1 to 99.
  - Item and face keys must match `/^[a-z0-9][a-z0-9_-]{0,63}$/`, so no path or URL injection reaches sprite or art lookups.
  - `hairMode` must be in an allow-list, and `hand` must be `null`.

  An invalid or missing value falls back to the seed look. `RoomPresenceMember.character` is optional (`types.ts:34`), so older answers still work. I found no direct use of `character` in presence-api or map-view files under `src/ui`; the lobby roster reads it only through `lobbyWho`.

- 🟢 **R7 is unaffected.** `listRoomPresence` is read-only and returns only `200` or `404 not_found` (`read.ts:14-16, 26-27`). The diff adds no 401 or 403 and no side effects.

- 🟢 **The dev page is dev-only.** `page.tsx:5-9` renders only when `process.env.NODE_ENV === "development"` and otherwise calls `notFound()`. The demo is loaded with a dynamic import inside that branch, so production does not reference it. The `/home/user/simap/src/app/dev/roommap-lobby/` folder has no `@/server` imports, no env reads other than the guard, no tokens or secrets, and no `apiFetch` calls (`LobbyDemo.tsx:15` notes it has no API). R1 is respected.

- 🟡 **Note only, no fix required:** `read.ts:42` reads the look options only when the room has a seatless row, which keeps the cost bounded. If that read throws, the whole presence answer becomes a 500, the same as layout does today. This is acceptable.

### Follow-ups (out of scope)
None.

## Attempt 2

**Verdict: PASS. Nothing blocks and nothing must be fixed.**

I had no git or shell access in this run, so I read the files directly and compared them with the line references in my Attempt 1 report (`/home/user/simap/work/tickets/SIM-229.3/security-review.md`).

### Findings

- 🟢 **The two label changes add no risk.** In `/home/user/simap/src/app/dev/roommap-lobby/LobbyDemo.tsx:51` and `:59`, the labels are now `{"Check in one more"}` and `{"Check out"}`. These are fixed strings that React escapes when it renders them. Nothing user-controlled reaches them and there is no `dangerouslySetInnerHTML`. This matches what `impl-log.md` says for Attempt 2.

- 🟢 **The demo is still dev-only.**
  - `/home/user/simap/src/app/dev/roommap-lobby/page.tsx:5-9` renders only when `process.env.NODE_ENV === "development"` and otherwise calls `notFound()`.
  - The demo is still loaded with a dynamic import inside that check.
  - `LobbyDemo.tsx` imports only `@/lib`, `@/ui` and local fixtures, with no `@/server` imports (R1 holds).
  - It reads no env values and holds no secrets or tokens.
  - It makes no network calls: `noApi` at `:16` always returns a 404 `Response`.
  - The folder has the same files as before: `page.tsx`, `page.test.tsx`, `lobby-fixture.ts` and `LobbyDemo.tsx`.

- 🟢 **`/home/user/simap/src/server/presence/read.ts` is as I reviewed it.**
  - It starts with `import "server-only"`.
  - It checks `findVisibleRoom` at `:26`, then runs the query through `orgQuery` with `p.org_id = $1` and `m.org_id = p.org_id` (`:29-40`).
  - The only new column is `m.pixel_look_v2` at `:34`. The response never includes the raw value, only the result of `characterOfStored` (`:56-63`).
  - It does not select email or `sub`, and sends no pet.
  - It returns only `200` or `404 not_found`, and it has no side effects (R6 and R7 still hold).

- 🟡 **Note only, carried from Attempt 1:** `read.ts:42` reads the look options only when the room has a seatless row. If that read throws, the whole presence answer becomes a 500, the same as layout does today. This is acceptable and needs no fix.

### Follow-ups (out of scope)
None.
