Status: READY

# Plan — SIM-248: Pets follow lobby members on the map

Expected risk tier: **medium** (UI + one server read file; no schema, no auth, no config, no build/deploy files).
Run mode: Ming asked for no approval stop (ticket Notes, 2026-12-17, batch 2026-12-17-12, auto-merge). The consults'
default answers are taken as decisions (see *Decisions taken*).

## Scope summary
- Ticket goal: "A lobby member's pet is drawn and follows them on the map, as a seated member's pet does, so the lobby
  looks like any room."
- `docs/spec-v1.md` PRE-16 (line 2497): "Fixtures, sit spots (`chair.public`, `sofa`), the jukebox and the kiosk work
  as in any room." Line 2531: "chat (PRE-08), status (PRE-10), emotes (PRE-11) and find a colleague (PRE-12 ...) work
  as in any room."
- `docs/spec-v1.md` VIS-08 *Following on the check-in map* (lines 2760-2767): "The equipped pet of every character drawn
  on the check-in map (own and others', PRE-06, PRE-09) follows its owner one tile behind along the owner's PRE-07 /
  PRE-09 walk path at the same speed: on walk-in it enters behind the owner, on walk-out it leaves behind the owner,
  and on a free move it walks the owner's path one tile behind. The pet's position is computed in each browser ... no
  server call, no position sync, nothing stored, no audit (display-only, D78 ...). Pets do not block anyone and may
  overlap characters and each other. The Butterfly flies instead (D221) ... circles around the top of its owner's
  head (seated, standing or walking)".
- VIS-08 *Equipping* (line 2751): the visible/worn and `item_locked` rules are checked when the look is **saved**, not
  at read time.
- Deferral being lifted: SIM-229.3 Q4 ("not drawn; follow-up"), recorded at `src/lib/presence/home.ts:25`.

### Decisions taken (consult defaults, no approval stop)
- D-a (architect Q1/Q2): a lobby pet whose item is hidden, locked, or whose org has points off **is still drawn**. The
  read applies no unlock/visibility filter, same as the seat path (`src/server/layout/layout.ts:247-256`,
  `petOfStored` doc "Hidden rows are drawn: they are worn"). The save path is the gate.
- D-b (frontend Q2): lobby pets **do not sleep**. This comes for free: `offSeatSleepers`
  (`src/lib/sprites/pet-follow.ts:65-76`) and the RoomMap `sleepKey` (RoomMap.tsx:328-330) only take owners with raw
  `rest.kind === "sit"`; a lobby character at home has `rest.kind === "seat"`. No code is added for this.
- D-c (frontend Q1): a lobby owner at home faces **"s"**. Verified in code: `motionFrame` draws a lobby home character
  with `pose: { anim: "stand", dir: "s" }` (`src/lib/sprites/move.ts:363-371`), and the lobby fade uses the same pose
  (`src/lib/sprites/walk.ts:275`).
- D-d (architect Q3): `/dev/roommap-lobby` gets pet fixtures (one bundled walking pet, one Butterfly).
- D-e (frontend Q3): the "Never a pet (Q4)" comment is replaced with a SIM-248 reference.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A lobby member with a pet has it drawn next to them and it follows their walk. | `pet-follow.test.ts › SIM-248 lobby home …` (rest tile and rest frame non-null at spawn); `move.test.ts › SIM-248 a lobby walk from and back to spawn carries the pet …`; `depth.test.ts › SIM-248 a remote lobby character at home draws its pet …`; `home.test.ts › H6`; DB test `lobby-read.db.test.ts › L14`. Local run: `pnpm dev`, open `/dev/roommap-lobby`: member 1 (standing away) has a cat beside it, member 2 has the Butterfly circling its head at spawn; "Check in one more" walks member 3 in with a shiba one tile behind, which then sits beside it. Screenshots + GIF in the PR. |
| 2 | A lobby member without a pet draws as today. | `home.test.ts › H4` (no `pet` key without a pet); `pet-follow.test.ts › SIM-248 … no pet → null`; demo member 4 ("Check in one more" twice) draws with no pet. |
| 3 | Seated rooms render exactly as before (golden snapshot unchanged). | `pnpm test` passes `src/lib/sprites/placement.golden.test.ts` with no snapshot file in the diff (`git diff --stat origin/main -- '**/__snapshots__/**'` is empty); `lobby-read.db.test.ts › L2` and `L14` assert seated rows have no `pet` (and no `character`) key. |
| 4 | The pet field is org-scoped (R6) and optional (older answers still work). | `lobby-read.db.test.ts › L14` (another org's pet id → no `pet`); code review: no new query, `pet` comes from the existing org-scoped `lookOpts` (`readLookOptions(db, scope)`); `home.test.ts › H6` (absent `pet` → `Who` without `pet`); `RoomPresenceMember.pet` is optional in the type. |

## Ming verification after merge
- On the hosted app, check in to a real lobby with a member who wears a pet (bundled and, if available, an uploaded
  pet): the pet is drawn beside the character and follows a walk. The uploaded pet case needs real uploaded art, which
  the dev demo does not have.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/presence/types.ts` (lines 33-35) | Add `/** Seatless (lobby) rows only: the pet draw key (`pet.<key>`); absent = no pet or an older answer (SIM-248). */ pet?: string;` after `character?`. | Contract (AC4, optional). | No |
| `src/server/presence/read.ts` (lines 3, 56-63) | Import `petOfStored` from `@/lib/character-look/resolve`; inside the existing `r.seat_id === null && lookOpts` branch compute `const pet = petOfStored(r.pixel_look_v2, lookOpts)` and spread `...(pet ? { pet } : {})` next to `character`. No SQL change, no new query; seated rows unchanged. | Server source of the pet (AC1, AC4). | No |
| `src/lib/presence/home.ts` (lines 1, 25-29) | Import `isPetDrawKey` (from `@/lib/character-look/resolve`, where it is defined at line 142); `lobbyWho` takes `Pick<RoomPresenceMember, "memberId" \| "character" \| "pet">` and adds `...(isPetDrawKey(m.pet) ? { pet: m.pet } : {})`; replace "Never a pet (Q4)" with "its pet when the answer carries a valid one (SIM-248; was Q4)". | Client wire check (AC1, AC2). | No |
| `src/lib/sprites/pet-follow.ts` (lines 16-17, 27-62, 95-118) | Add `petRestOf` helper; widen `PetOwner`; use the helper in `offSeatRests`, `petRestTile`, `petRestFrame` (see *Approach* step 3). | A lobby character at home has no pet rest today (verified below). | No |
| `src/ui/roomlayout/RoomMap.tsx` (lines 252-261, 315-321) | `uploadedRefsOf` second argument adds `...(lobby ?? []).map((m) => m.who.pet)`; `restOwners` filter uses `petRestOf(m).kind !== "seat"`; `ownersKey` serialises `petRestOf(m)` instead of `m.rest`. | Uploaded lobby pets load their sheet; lobby home owners join the off-seat allocation. | No |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` (lines 23-30) | Give fixture members pets: `ids[0]` `"pet.cat_orange"`, `ids[1]` `"pet.butterfly"`, `ids[2]` `"pet.shiba"`, `ids[3]`+ none. Update the doc comment. Any new or changed JSX text is written as `{"…"}` (`src/ui/copy/no-literals.test.ts`). | Demo for the PR screenshots (D-d). | No |
| `src/server/presence/lobby-read.db.test.ts` | Add `L14`; extend `L2` with a seated-row `pet` key check. | AC3, AC4. | No |
| `src/lib/presence/home.test.ts` (lines 78-88) | Rename/adjust `H4`, add `H6`. | AC1, AC2. | No |
| `src/lib/sprites/pet-follow.test.ts` | New `describe("SIM-248 lobby home pet rest", …)`. | AC1, D-b. | No |
| `src/lib/sprites/move.test.ts` | One case: lobby walk out of spawn and back carries the pet. | AC1 (follow). | No |
| `src/lib/sprites/depth.test.ts` | Two cases: remote lobby home motion with a walking pet and with the Butterfly. | AC1 (drawn). | No |
| `work/tickets/SIM-248/screenshots/` (new) | `lobby-pets.png`, `lobby-pets-2x.png`, `lobby-pet-walk.gif`. | CLAUDE.md UI PR rule. | No |

`src/lib/sprites/depth.ts` is **not** modified: its `follow()` (lines 251-290) calls `offSeatRests([rest], …)` and
`petRestFrame(rest, r)` with the whole `Motion`, so the normalisation inside those functions covers it. `move.ts`,
`walk.ts`, `ownMove.ts`, `remoteMove.ts`, `useWalks.ts` and `placement.ts` are not modified.

## Data model / migration
None. `members.pixel_look_v2` already holds `pet` (VIS-08 *Equipping*) and is already selected by the presence read.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | existing room presence route (handler calls `listRoomPresence`) | unchanged | `members[i].pet?: string` added on seatless rows only, when the member wears a resolvable pet; absent otherwise. Every other field unchanged. | unchanged | unchanged (any org member, R6 via token `org`) |

Additive and optional: older clients ignore it; a newer client reading an older answer sees no `pet` and draws no pet.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/presence/lobby-read.db.test.ts › L14 a seatless row carries its pet; a seated row never does; no pet, an unknown id or another org's pet id has no pet key` | Set `members.pixel_look_v2` with a valid base look (pattern of `src/server/layout/layout.db.test.ts:290-320`: skin/hair/shirt/pants/style ids of the org, then `pet` = the org's `wardrobe_items` row with `builtin_key = 'cat_orange'`). Lobby member → `pet === "pet.cat_orange"` and `character` unchanged vs. no pet. Same look on a seated member in `w.r1` → no `pet` key. Pet id `00000000-0000-4000-8000-0000000fffff` → no key. Org B's `cat_orange` id on org A's member → no key (R6). `pnpm test:db`. |
| `src/server/presence/lobby-read.db.test.ts › L2` (extend) | `r1` members also satisfy `!("pet" in m)`. |
| `src/lib/presence/home.test.ts › H4 a valid character is kept; a missing or invalid one leaves the seed look; no pet without one` | Keep the existing assertions; `"pet" in lobbyWho(member({ character }))` stays false. |
| `src/lib/presence/home.test.ts › H6 a valid pet is kept; an absent or malformed one is dropped` | `pet: "pet.cat_orange"` and `pet: "pet.u-<uuid>-3"` kept; absent → no key; `"cat"`, `"pet."`, `"pet.Cat"`, `"item.cat"`, `42 as never`, `null as never` → no key, never throws; `lobbyRoster` passes `pet` through. |
| `src/lib/sprites/pet-follow.test.ts › SIM-248 petRestOf: a lobby character at home stands on its spawn facing s; seat home and off-home rests unchanged` | Helper semantics (D-c). |
| `… › SIM-248 offSeatRests places a lobby home owner's pet like a standing owner at its spawn` | Result equals `offSeatRests` for `{ who, rest: { kind: "stand", tile: spawn, dir: "s" } }`; key = seed. |
| `… › SIM-248 petRestTile and petRestFrame: non-null for a lobby home owner with a pet (sit, dir s); null without a pet; a seated owner still uses its seat rest` | AC1, AC2, seat unchanged. |
| `… › SIM-248 offSeatSleepers never returns a lobby home owner's pet` | D-b. |
| `src/lib/sprites/move.test.ts › SIM-248 a lobby walk from spawn and back carries the pet from and to its rest tile` | `atLobby(whoWithPet, spawn)` + an in-room walk to a free tile, with `pets: { rests: {}, owners: [lobbyHome] }`: `walk.petFrom` equals `petRestTile` of the home motion; the walk back home has `petTo` equal to it. |
| `src/lib/sprites/depth.test.ts › SIM-248 a remote lobby character at home draws its pet; the Butterfly circles its head` | `layerPainters` with `remote: [atLobby({ …, pet: "pet.shiba" }, spawn)]` and `offSeat` from `offSeatRests` → a pet frame painter exists; with `pet.butterfly` → fly painters exist (existing behaviour, regression guard). |
| `src/lib/sprites/placement.golden.test.ts` (unchanged) | AC3: passes with no snapshot update. |

Regression set the implementer must keep green: existing `pet-follow.test.ts`, `move.test.ts`, `depth.test.ts`,
`walk.test.ts` (lobby cases at 996-1013), `src/app/dev/roommap-lobby/page.test.tsx`, `src/ui/copy/no-literals.test.ts`.
**The implementer runs the FULL `pnpm test` after its last commit** (not a filtered run), plus `pnpm format:check`,
`pnpm typecheck && pnpm check:layers`, `pnpm build`, and `pnpm test:db src/server/presence/lobby-read.db.test.ts` when a
local Postgres is available (CI runs the full `pnpm test:db` otherwise; record which in impl-log).

## Approach
1. **Type** (`types.ts`): add optional `pet?: string` to `RoomPresenceMember` (not `string | null`: absent means no
   pet, matching the seat view contract and `...(pet ? { pet } : {})` in layout.ts).
2. **Server** (`read.ts`): in the existing seatless branch (lines 56-63) build `character` and `pet` from the same
   `lookOpts`. Shape:
   ```ts
   ...(r.seat_id === null && lookOpts ? lobbyLook(r, lookOpts) : {}),
   ```
   or inline; either way `pet` is spread only when `petOfStored` returns non-null. No SQL change, no new query, the
   `rows.some(...)` gating of `readLookOptions` stays (architect R-1, R-2). R6: rows come from `orgQuery` scoped by the
   token org and `lookOpts` from `readLookOptions(db, scope)`, so another org's item id never resolves. R7: read only,
   no new error paths.
3. **Rest/follow: verified in code, smallest correct change.**
   - What already works once `who.pet` is set: lobby characters' `Who` flows from `lobbyMap` (RoomMap.tsx:281-289) into
     `useWalks`, `useOwnSync.lobbyWho` (ownMove.ts:228-231) and `useRemoteSync.lobby` (remoteMove.ts:107-109).
     Door walk-in/out (`planWalk`, walk.ts:268-285) are drawn as walkers and `depth.ts` `follow()` calls `petFrame`,
     whose `petNode` falls back to `path[0]` without `petFrom` (walk.ts:394-400), so the pet already enters and leaves
     one tile behind (VIS-08 *Following*). The Butterfly needs only an owner painter (depth.ts:259-277), which a lobby
     character at home has (`motionFrame`, move.ts:362-371), so it already circles. A lobby character standing or
     sitting away from spawn has `rest.kind` `stand`/`sit` and is already handled (GAME-041.1).
   - **Gap (confirmed):** a lobby character at home is `atLobby` (move.ts:72-82): `seatId: null`, `spawn`, `rest:
     { kind: "seat" }`. Then `restOwners` skips it (RoomMap.tsx:316), `offSeatRests` skips it (pet-follow.ts:33),
     `petRestTile` returns null (pet-follow.ts:102) and `petRestFrame` returns null (pet-follow.ts:110). Result: no pet
     at spawn (idle members, i.e. most lobby members), and in-room walks out of/back to spawn (`build`, move.ts:196-201)
     start and end with no pet tile.
   - **Fix:** one pure helper in `pet-follow.ts`, applied at read time (never stored, since `atHome` resets `rest` to
     `seat` on every return, move.ts:89-96):
     ```ts
     /** SIM-248: a lobby character at home stands on its spawn facing "s" (as `motionFrame` draws it); its pet rests as a standing owner's. */
     export const petRestOf = (o: PetOwner): Rest =>
       o.rest.kind === "seat" && o.seatId === null && o.spawn
         ? { kind: "stand", tile: o.spawn, dir: "s" }
         : o.rest;
     ```
     with `export type PetOwner = Pick<Motion, "who" | "rest"> & Partial<Pick<Motion, "seatId" | "spawn">>;` (`Rest`
     imported as a type from `./move`, like `Motion`). Existing callers passing `Motion` or `{ who, rest }` still
     type-check.
     - `offSeatRests`: map each owner to `{ who, pet, rest: petRestOf(o) }` before the `kind !== "seat"` filter, and
       use that normalised `rest` for `stood`, `anchors` and the spot label.
     - `petRestTile`: `const rest = petRestOf(m); if (rest.kind === "seat") return m.seatId === null ? null :
       seatRestTile(rests, m.seatId);` then `offSeatRests([...others, m], …)` (normalised inside).
     - `petRestFrame`: `const rest = petRestOf(m); if (rest.kind === "seat" || !r) return null;` and `dir: rest.dir`.
     - RoomMap: `restOwners` filter `m != null && !!m.who.pet && petRestOf(m).kind !== "seat"`; `ownersKey` uses
       `petRestOf(m)`. `sleepKey` and `offSeatSleepers` keep raw `m.rest.kind === "sit"` (D-b).
   - Why this and not a separate spawn allocator (architect R-6, frontend rec. 3): it reuses the GAME-041.1 allocator,
     so all browsers agree (member-seed order), seat rests stay reserved and never shift, and the walk planners
     (`getPetOwners` → `c.pets.owners`) and the drawn rest use the same owner list, so a walk's end tile matches the
     drawn rest. Seat motions (`seatId !== null`) are untouched by `petRestOf`, so seat rooms are byte-identical.
     Not needed: the frontend consult's separate depth.ts edits (depth passes the whole `Motion` into the normalised
     functions).
4. **Client wire** (`home.ts`): `isPetDrawKey` gate as in `map-view.ts`; malformed is dropped silently.
5. **Uploaded lobby pets** (RoomMap.tsx:258): add `...(lobby ?? []).map((m) => m.who.pet)` to the pet refs so
   `pet.u-<id>-<v>` sheets load (architect R-4). Add nothing to the `useMemo` deps (`lobby` is already one).
6. **Demo** (`LobbyDemo.tsx`): `who: { seed: id, look: null, ...(PETS[i] ? { pet: PETS[i] } : {}) }` with a local
   `const PETS = ["pet.cat_orange", "pet.butterfly", "pet.shiba"]` by index; the RoomMap already gets a `presenceView`,
   so pets draw. Keep the existing bubble/emote/position fixtures.
7. **Screenshots** (`pnpm dev`, Playwright, `/dev/roommap-lobby`): `lobby-pets.png` (1x, initial: cat beside the
   standing member, Butterfly over member 2 at spawn), `lobby-pets-2x.png`, `lobby-pet-walk.gif` (click "Check in one
   more": member 3 walks in from the door with the shiba one tile behind, then the shiba sits beside it). Commit under
   `work/tickets/SIM-248/screenshots/`, link with `?raw=true` blob URLs in the PR body.

CLAUDE.md rules: R1 (lib code stays pure; `home.ts` imports lib only; RoomMap imports lib only; `check:layers`), R6
(step 2), R7 (no new error path), R3 (no config), R2 (no schema), R4 (only the files above), R5 (tests above; full
`pnpm test`), D36 (no new UI copy; demo labels are dev-only `{"…"}` literals).

## Specialist input used
- Architect R-1 (optional `pet` on seatless rows via `petOfStored`, spread only when non-null): **adopted**.
- Architect R-2 (no new query, keep options-read gating): **adopted**.
- Architect R-3 (`isPetDrawKey` in `lobbyWho`, update comment): **adopted**.
- Architect R-4 (`uploadedRefsOf` includes lobby pets): **adopted**.
- Architect R-5 (DB test + `lobbyWho` Vitest + golden unchanged): **adopted** (L14, H6).
- Architect R-6 (reuse `offSeatRests`/`restOwners`; separate allocator only if an idle member is missed): **adopted
  with the verified fix**: idle members at spawn are missed today, so a normalisation helper is added, not a new allocator.
- Architect Q1-Q3 defaults: **adopted** as D-a, D-d.
- Frontend rec. 1 (`pet?: string | null`): **adjusted** to `pet?: string` (absent = none; matches the seat view and the
  architect's contract).
- Frontend rec. 2 (`m.pet ? …`): **adjusted** to `isPetDrawKey` (wire check, architect R-3).
- Frontend rec. 3 (`effectiveRest` helper used in pet-follow and RoomMap): **adopted** as `petRestOf`; its depth.ts
  edits **rejected** as unnecessary (normalisation lives inside `offSeatRests`/`petRestFrame`, which depth.ts calls).
- Frontend rec. 4-6 (uploadedRefsOf, tests, demo + screenshots/GIF): **adopted**; `remote.test.ts` case dropped in
  favour of the `move.test.ts` and `depth.test.ts` cases, which cover the same pure paths.
- Frontend open questions: dir "s" (verified, D-c), no sleep (D-b), comment update (D-e).

## Assumptions
- Bundled pet keys `pet.cat_orange`, `pet.shiba`, `pet.butterfly` are in the office atlas (used by existing tests:
  `resolve.test.ts:326`, `depth.test.ts:262,612`, `pet.ts:35`).
- A lobby pet may overlap another member's spawn tile or character (offSeatRests reserves seat rests only). Spec allows
  it ("Pets do not block anyone and may overlap characters and each other").
- Door walk-in/out in a lobby: the pet follows one tile behind (spec), but `planWalk`'s lobby branch (walk.ts:268-285)
  does not `stampPet`, so at the end of a walk-in the pet can step up to two tiles from its last walk tile to its rest
  tile, and at the start of a walk-out it starts from the owner's tile. This is a polish item, not an AC failure; it
  goes to follow-ups (FU-1) to avoid a `walk.ts` → `pet-follow.ts` import cycle in this ticket.
- `lobbyKey` (RoomMap.tsx:280) serialises `who`, so a pet change re-keys the lobby map; it changes only when a look
  changes, as for `character` today.
- Hotspots: no other ticket in `IN_PROGRESS`, `REVIEW` or `DONE` touches these files (board: SIM-225 DONE is the
  Profile tab). Expect no rebase.
- Estimated diff: about 60 lines of product code, about 150 lines of tests, plus the demo. One cycle.

## Blocking questions
None. (Open questions answered by consult defaults per Ming's no-stop instruction; see *Decisions taken*.)

## Split proposal
None.

## Follow-ups (not in this ticket, R4)
- FU-1: stamp lobby door walk-in/out with the pet's rest tile (`stampPet` in the lobby branch of `planWalk`, or in
  `presenceMove`'s `planned()`), so the pet bridges smoothly to/from its rest beside the spawn.
